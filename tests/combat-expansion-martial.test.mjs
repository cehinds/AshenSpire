import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { stanceRatingBonus } from '../src/model/stanceRules.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import {
    applyCombatExpansionMartial,
    combatExpansionMartialOverlay,
} from '../src/content/combatExpansionMartial.js';
import {
    tacticalCarrier,
    prepareTacticalCard,
    primeEnemyCounter,
    expandedEnemyMove,
} from '../src/engine/combatCardTactics.js';
import {
    matchupRiderEffects,
    beginTacticalAction,
    setCombatStance,
    armCombatCounter,
    recordTacticalContact,
    completeTacticalAction,
} from '../src/engine/combatMatchups.js';
import { combatExpansionEntityProblems } from '../src/model/combatTacticsRules.js';
import { previewAvoidance } from '../src/engine/combatAvoidance.js';
import { applyStatusPressure } from '../src/engine/combatStatusControl.js';
import { createCombat, previewCard } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import {
    combatExpansionMartialTables,
} from '../src/content/generated/combatExpansionMartialTables.js';
import { readFileSync } from 'node:fs';

// These checks read the authored card numbers, so every card keeps its authored cost and numbers: it opts out of the
// cost formula (costRule 'fixed', SPEC §4.3a), which tests/action-costs-*.test.mjs cover.
const authoredCosts = (bundle) => ({
    ...bundle,
    cards: bundle.cards.map((card) => ({ ...card, costRule: 'fixed' })),
});

const registries = createRegistries(authoredCosts(contentBundle));

const REPLY_FIXTURE = JSON.parse(
    readFileSync(new URL('./fixtures/mechanics/counter-reply-poise.json', import.meta.url), 'utf8'),
);
const REPLY_OPS = [
    'damage',
    'poiseDamage',
];

// Shipped card numbers are Score Studio's: the reply card keeps its other effects
// and earns the fixture's amounts.
function ReplyFixtureDef(cardId, abilityRank)
{
    const def = resolveCard(registries, { cardId, abilityRank }, 2);
    const sourceBase = combatExpansionMartialTables.replySourceBase[cardId];
    const effects = [];
    for (const effect of def.effects)
    {
        if (!REPLY_OPS.includes(effect.op))
        {
            effects.push(effect);
            continue;
        }
        if (effect.if)
        {
            effects.push({ ...effect, amount: REPLY_FIXTURE.conditionalAmount });
        }
    }
    const earnedDamage = sourceBase.damage + REPLY_FIXTURE.earnedDamage;
    const earnedPoise = sourceBase.poise + REPLY_FIXTURE.earnedPoise;
    effects.push({ op: 'damage', target: 'enemy', amount: earnedDamage });
    effects.push({ op: 'poiseDamage', target: 'enemy', amount: earnedPoise });
    return applyCombatExpansionMartial({ ...def, effects });
}

// The Poise a reply returns: its configured base plus the damage and Poise
// it earned above its source base.
function ExpectedReplyPoise(cardId)
{
    return combatExpansionMartialTables.poiseReplies[cardId]
        + REPLY_FIXTURE.earnedDamage
        + REPLY_FIXTURE.earnedPoise;
}

test('Sweeping Blow authors bodily Off Balance pressure without changing legacy cards or other Sweeps', () =>
{
    const original = resolveCard(registries, { cardId: 'sweepingBlow' }, 1);
    const before = JSON.stringify(original);
    const projected = applyCombatExpansionMartial(original);
    assert.deepEqual(projected.effects.find(effect => effect.status === 'offBalance'), {
        op: 'buildup',
        target: 'allEnemies',
        status: 'offBalance',
        amount: 3,
        camp: 'physical',
        recoveryProfile: 'bodily',
    });
    assert.equal(combatProfileFor(projected).maneuver, 'sweep');
    assert.equal(projected.targeting, 'area');
    assert.match(projected.textTemplate, /Off Balance buildup/);
    assert.equal(JSON.stringify(original), before);
    assert.ok(!original.effects.some(effect => effect.status === 'offBalance'));
    assert.ok(
        !applyCombatExpansionMartial(resolveCard(registries, { cardId: 'hewingArc' }, 1)).effects
            .some(effect => effect.status === 'offBalance'),
    );
    const f = fixture(),
        pressure = projected.effects.find(effect => effect.status === 'offBalance');
    const first = applyStatusPressure(
        f.ctx,
        f.source,
        pressure.status,
        pressure.amount,
        f.target,
        pressure,
    );
    assert.equal(first.acceptedBuildup, 3);
    assert.equal(f.source.statuses.offBalance, undefined);
    const second = applyStatusPressure(
        f.ctx,
        f.source,
        pressure.status,
        pressure.amount,
        f.target,
        pressure,
    );
    assert.equal(second.activeAdded, 1);
    assert.equal(f.source.statuses.offBalance.stacks, 1);
});

test('base and upgraded Sweeping Blow full previews bind their printed Off Balance amount', () =>
{
    for (const upgraded of [false, true])
    {
        const ref = { cardId: 'sweepingBlow', instanceId: 'sweep-preview', upgraded };
        const combat = createCombat({
            registries,
            rng: createRng(901),
            combatExpansionVersion: 2,
            enemyIds: ['wanderingSoldier'],
            player: {
                classId: 'reaver',
                maxHp: 100,
                hp: 100,
                maxMana: 10,
                mana: 10,
                maxStamina: 10,
                stamina: 10,
                energyMax: 10,
                drawPerTurn: 1,
                deck: [ref],
            },
        });
        const preview = previewCard(combat, ref.instanceId, combat.enemies[0].id);
        assert.equal(preview.tokens.offBalance, 3);
        assert.match(preview.resolvedDefinition.textTemplate, /\{offBalance\} Off Balance buildup/);
        const fullText = preview.resolvedDefinition.textTemplate.replace(
            /\{([^}]+)\}/g,
            (match, token) => preview.tokens[token] ?? match,
        );
        assert.match(fullText, /Add 3 Off Balance buildup to ALL enemies/);
        assert.ok(!fullText.includes('{'), fullText);
    }
    const projected = applyCombatExpansionMartial({
        ...registries.cards.get('sweepingBlow'),
        upgrade: {
            effects: [{ op: 'damage', target: 'allEnemies', amount: 8 }],
            textTemplate: 'Deal {damage} damage twice.',
        },
    });
    assert.match(projected.upgrade.textTemplate, /Off Balance buildup/);
});
const player = () => ({
    id: 'player',
    kind: 'player',
    alive: true,
    hp: 50,
    block: 0,
    statuses: {},
    ratings: { ar: 4, dr: 3, pr: 9 },
});
const fixture = () =>
{
    const queue = [],
        target = player(),
        source = { id: 'enemy', kind: 'enemy', alive: true, hp: 50, statuses: {} };
    const ctx = createCombat({
        registries,
        rng: createRng(901),
        combatExpansionVersion: 2,
        enemyIds: ['wanderingSoldier'],
        player: {
            classId: 'reaver',
            maxHp: 50,
            hp: 50,
            maxMana: 10,
            mana: 10,
            maxStamina: 10,
            stamina: 10,
            energyMax: 10,
            drawPerTurn: 1,
            deck: [],
        },
    });
    target.counters = structuredClone(ctx.player.counters);
    Object.assign(ctx, {
        player: target,
        enemies: [source],
        ratingsRules: {},
        queue,
        enqueue: action => queue.push(action),
        emit()
        {},
    });
    // These cases isolate prepared payloads after a landed hit, so force a natural20.
    ctx.rng.int = (stream, min, max) =>
    {
        assert.equal(stream, 'combatAvoidance');
        assert.equal(max, 20);
        return 20;
    };
    return { ctx, queue, target, source };
};

test('legacy Martial overlay covers its shipped physical identities and never mutates definitions', () =>
{
    const physical = registries.cards.all().filter(card =>
        !card.id.startsWith('base.') && card.minCombatExpansionVersion !== 2
        && combatProfileFor(card).camp === 'physical'
    );
    assert.ok(physical.length >= 140);
    for (const def of physical)
    {
        assert.ok(combatExpansionMartialOverlay[def.id], def.id);
        const original = JSON.stringify(def),
            card = applyCombatExpansionMartial(def),
            profile = combatProfileFor(card);
        assert.equal(profile.camp, 'physical', def.id);
        assert.ok(['melee', 'reach', 'ranged'].includes(profile.range), def.id);
        assert.ok(['single', 'area'].includes(profile.targeting), def.id);
        assert.equal(JSON.stringify(def), original);
    }
});

test('a bow equipment projection keeps a Reach attack and spell basics retain authored Spell camp', () =>
{
    const bow = applyCombatExpansionMartial(
        resolveCard(registries, { cardId: 'strike', profileId: 'bowPierceAttack' }),
    );
    assert.equal(combatProfileFor(bow).maneuver, 'attack');
    assert.equal(bow.range, 'reach');
    assert.ok(bow.tags.includes('delivery:projectile'));
    const spell = resolveCard(registries, { cardId: 'strike', profileId: 'staffMagicAttack' });
    assert.equal(applyCombatExpansionMartial(spell), spell);
});

test('printed zero HP cannot invent an AR/PR return and explicit bonuses remain effective', () =>
{
    const f = fixture(),
        def = {
            id: 'guardCounter',
            type: 'attack',
            tags: ['camp:spell', 'maneuver:counter'],
            counterPayload: { hp: 0, poise: 4, ward: 2 },
            effects: [],
        };
    prepareTacticalCard(
        f.ctx,
        f.target,
        f.source,
        tacticalCarrier(def, { cardId: def.id }),
        [],
        {},
        { poiseBonus: 2 },
    );
    assert.deepEqual(f.target.combatCounter.payload, { hp: 0, poise: 6, ward: 2 });
});

test('authored impact Counter is especially punishing only to its covered Smash contact', () =>
{
    for (const maneuver of ['attack', 'smash'])
    {
        const f = fixture(),
            def = applyCombatExpansionMartial(
                resolveCard(registries, { cardId: 'riposte', abilityRank: 0 }, 2),
            );
        const carrier = tacticalCarrier(def, { cardId: def.id });
        prepareTacticalCard(f.ctx, f.target, f.source, carrier, def.effects);
        const incoming = {
            combatProfile: { camp: 'physical', maneuver, range: 'melee', targeting: 'single' },
        };
        const receipt = beginTacticalAction(f.ctx, f.source, f.target, incoming, [{ amount: 8 }]);
        recordTacticalContact(receipt, { blocked: receipt.amount });
        completeTacticalAction(f.ctx, f.source, f.target, incoming, receipt);
        assert.deepEqual(
            f.queue.filter(action =>
                action.effect.op !== 'completeCombatAction' && !action.meta?.stanceEntry
                && !action.meta?.stanceRestore
            ).map(action => [action.effect.op, action.effect.amount]),
            [['poiseDamage', maneuver === 'smash' ? 6 : 4]],
        );
    }
});

test('Shield Bash is Counter with authored Block and Poise instead of immediate Smash damage', () =>
{
    const f = fixture(), def = ReplyFixtureDef('shieldBash', 0);
    const carrier = tacticalCarrier(def, { cardId: def.id, type: def.type });
    const support = prepareTacticalCard(f.ctx, f.target, f.source, carrier, def.effects);
    assert.equal(combatProfileFor(def).maneuver, 'counter');
    // Its earned damage and Poise both return as Poise; the Counter deals no HP.
    const payload = { hp: 0, poise: ExpectedReplyPoise('shieldBash'), ward: 0, smashPoiseBonus: 2 };
    assert.deepEqual(f.target.combatCounter.payload, payload);
    assert.deepEqual(support, [{ op: 'block', target: 'self', amount: 5 }]);
    assert.equal(def.ratingId, 'dr');
});

for (
    const { name, fallback, poise, effects, expected } of [
        { name: 'absent Poise gets the default', expected: 3 },
        { name: 'absent Poise gets the configured fallback', fallback: 7, expected: 7 },
        { name: 'zero configured fallback stays zero', fallback: 0, expected: 0 },
        { name: 'authored positive Poise is not inflated', fallback: 7, poise: 5, expected: 5 },
        { name: 'zero numeric payload has no Poise damage', fallback: 7, poise: 0, expected: 7 },
        {
            name: 'authored zero Poise opcode suppresses fallback',
            fallback: 7,
            effects: [{ op: 'poiseDamage', target: 'player', amount: 0 }],
            expected: 0,
        },
    ]
)
{
    test(`enemy partial Counter: ${name}, retaining Ward and Barrier`, () =>
    {
        const f = fixture(),
            move = {
                tags: ['camp:spell', 'maneuver:counter', 'counter:spell'],
                counterPayload: { ward: 2, ...(poise !== undefined ? { poise } : {}) },
                barrier: 5,
                ...(effects ? { effects } : {}),
            };
        const before = structuredClone(move);
        if (fallback !== undefined)
        {
            f.ctx.stanceRules = { fallbackPoise: fallback };
        }
        f.source.enemyId = 'fixture';
        f.source.intent = { moveId: 'counter' };
        primeEnemyCounter(f.ctx, f.source, move, 'counter');
        assert.deepEqual(f.source.combatCounter.payload, { hp: 0, poise: expected, ward: 2 });
        const support = f.queue.filter(action =>
            !action.meta?.stanceEntry && !action.meta?.stanceRestore
        );
        assert.deepEqual(support.map(action => action.effect), [{
            op: 'gainBarrier',
            target: 'self',
            amount: 5,
        }]);
        assert.equal(f.source.intent.counterDefensePrimed, true);
        assert.deepEqual(combatExpansionEntityProblems(f.source), []);
        assert.deepEqual(
            move,
            before,
            'Counter preparation preserves the authored partial payload',
        );
    });
}

test('support-only enemy Defense Barrier receives no Counter or fallback pressure', () =>
{
    const f = fixture(), move = { tags: ['camp:spell', 'maneuver:defend'], barrier: 5 };
    f.ctx.stanceRules = { fallbackPoise: 7 };
    f.source.enemyId = 'fixture';
    const projected = expandedEnemyMove(f.source, move, 'guard', f.ctx);
    assert.equal(projected.barrier, 5);
    assert.deepEqual(projected.effects, []);
    primeEnemyCounter(f.ctx, f.source, move, 'guard');
    assert.equal(f.source.combatCounter, undefined);
    assert.equal(f.queue.some(action => action.effect.op === 'poiseDamage'), false);
});

test('v2 typed riders author gauge buildup and suppress duplication of printed pressure', () =>
{
    const f = fixture(),
        carrier = {
            combatProfile: { camp: 'spell', damageType: 'lightning' },
            combatRiderTargets: [],
        };
    assert.deepEqual(
        matchupRiderEffects(f.ctx, f.source, f.target, carrier, { amount: 3, hpLoss: 3 }),
        [{
            op: 'buildup',
            status: 'paralysis',
            amount: 3,
            camp: 'spell',
            recoveryProfile: 'elemental',
        }],
    );
    const printed = { ...carrier, combatRiderTargets: [], appliedBuildupStatuses: ['paralysis'] };
    assert.deepEqual(
        matchupRiderEffects(f.ctx, f.source, f.target, printed, { amount: 3, hpLoss: 3 }),
        [],
    );
});

test('equipment object traits preserve Grounded Counter and caster-only spell HP eligibility', () =>
{
    const f = fixture();
    f.target.combatTraits = { grounded: true };
    f.source.combatTraits = { caster: true };
    const counter = {
        combatProfile: { camp: 'spell', maneuver: 'counter', range: 'reach', targeting: 'single' },
    };
    setCombatStance(f.ctx, f.target, counter);
    armCombatCounter(f.ctx, f.target, counter, { payload: { hp: 3 } });
    const incoming = {
        combatProfile: {
            camp: 'spell',
            maneuver: 'casting',
            school: 'lightning',
            range: 'reach',
            targeting: 'single',
        },
    };
    const receipt = beginTacticalAction(f.ctx, f.source, f.target, incoming, [{ amount: 3 }]);
    recordTacticalContact(receipt, { wardResisted: 3 });
    completeTacticalAction(f.ctx, f.source, f.target, incoming, receipt);
    assert.deepEqual(
        f.queue.filter(action =>
            action.effect.op !== 'completeCombatAction' && !action.meta?.stanceEntry
            && !action.meta?.stanceRestore
        ).map(action => action.effect.amount),
        [3],
    );
});

test('status-only previews do not advertise damage avoidance or consume readiness', () =>
{
    const f = fixture();
    f.target.combatStance = { maneuver: 'ranged', range: 'ranged' };
    f.target.combatEvade = { charges: 1, bonus: 0 };
    assert.equal(previewAvoidance(f.ctx, f.target, { range: 'melee' }, 0).chance, 0);
    assert.equal(f.target.combatEvade.charges, 1);
});

test('player action carriers expose actual electrical equipment traits to an enemy school Counter', () =>
{
    const f = fixture(), def = resolveCard(registries, { cardId: 'strike', abilityRank: 0 }, 2);
    f.target.combatTraits = { conductive: true, insulated: true };
    let card = tacticalCarrier(def, {}, f.ctx, f.target);
    assert.ok(card.combatProfile.traits.includes('conductive'));
    assert.ok(card.combatProfile.traits.includes('insulated'));
    f.target.statuses.grounded = { stacks: 1 };
    card = tacticalCarrier(def, {}, f.ctx, f.target);
    assert.ok(card.combatProfile.traits.includes('grounded'));
    assert.ok(!card.combatProfile.traits.includes('conductive'));
});

test('permanent grades retain Quickstep Evade, bonus draws and once-per-turn support', () =>
{
    const card = applyCombatExpansionMartial(
        resolveCard(registries, { cardId: 'quickstep', abilityRank: 5 }, 2),
    );
    // W25-EvadeCards (intended by the design): Quickstep no longer gains a base Block (it grants Evade stacks, a Counter and a draw),
    // so there is no base Block for the grade to scale and its one authored draw is the only base draw; the grade keeps its Evade, reply damage and the once-per-turn Block and draw.
    assert.equal(card.effects.some(effect => effect.op === 'block' && !effect.oncePerTurn), false);
    assert.equal(
        card.effects.find(effect => effect.op === 'applyStatus' && effect.status === 'evade').stacks
            .per,
        2,
    );
    assert.equal(
        card.effects.filter(effect => effect.op === 'draw' && !effect.oncePerTurn).reduce(
            (sum, effect) => sum + effect.amount,
            0,
        ),
        1,
    );
    // The grade's Block size is a card number (Score Studio); the grade keeps a once-per-turn Block.
    const gradeBlock = card.effects.find(effect =>
        effect.op === 'block'
        && effect.oncePerTurn === 'grade-block'
    );
    assert.ok(gradeBlock?.amount > 0);
    assert.ok(
        card.effects.some(effect =>
            effect.op === 'draw' && effect.oncePerTurn === 'grade-draw' && effect.amount === 1
        ),
    );
});

test('zero-HP Counter grades move earned primary damage to Poise and preserve conditional reply bonuses', () =>
{
    const replyIds = [
        'shieldBash',
        'riposte',
        'progression-crimson-reprisal',
    ];
    for (const id of replyIds)
    {
        const f = fixture(), def = ReplyFixtureDef(id, 5);
        const carrier = tacticalCarrier(def);
        const support = prepareTacticalCard(f.ctx, f.target, f.source, carrier, def.effects);
        assert.equal(f.target.combatCounter.payload.hp, 0, id);
        assert.equal(f.target.combatCounter.payload.poise, ExpectedReplyPoise(id), id);
        assert.ok(
            support.some(effect => effect.op === 'draw' && effect.oncePerTurn === 'grade-draw'),
            id,
        );
    }
    // Riposte's reply bonus needs Block, so holding Block adds it.
    const f = fixture();
    f.target.block = 1;
    const def = ReplyFixtureDef('riposte', 5);
    prepareTacticalCard(f.ctx, f.target, f.source, tacticalCarrier(def), def.effects);
    const withBonus = ExpectedReplyPoise('riposte') + REPLY_FIXTURE.conditionalAmount;
    assert.equal(f.target.combatCounter.payload.poise, withBonus);
});

test('Prone combo impact is conditional on a successful Contact return, while conditional Evade needs Prone', () =>
{
    for (const prone of [false, true])
    {
        const f = fixture();
        if (prone)
        {
            f.target.statuses.prone = { stacks: 1 };
        }
        const def = {
            tags: ['camp:physical', 'maneuver:counter'],
            pronePoiseBonus: 2,
            counterPayload: { hp: 0, poise: 3, ward: 0 },
            effects: [],
        };
        const counter = tacticalCarrier(def);
        prepareTacticalCard(f.ctx, f.target, f.source, counter, []);
        const incoming = {
            combatProfile: {
                camp: 'physical',
                maneuver: 'attack',
                range: 'melee',
                targeting: 'single',
            },
        };
        const receipt = beginTacticalAction(f.ctx, f.source, f.target, incoming, [{ amount: 8 }]);
        recordTacticalContact(receipt, { blocked: receipt.amount });
        completeTacticalAction(f.ctx, f.source, f.target, incoming, receipt);
        assert.deepEqual(
            f.queue.filter(action =>
                action.effect.op !== 'completeCombatAction' && !action.meta?.stanceEntry
                && !action.meta?.stanceRestore
            ).map(action => [action.effect.op, action.effect.amount]),
            [['poiseDamage', prone ? 5 : 3]],
        );
        const shot = tacticalCarrier({
            tags: ['camp:physical', 'maneuver:ranged'],
            evade: { charges: 1, bonus: 0, advantage: true, whileStatus: 'prone' },
        });
        prepareTacticalCard(f.ctx, f.target, f.source, shot, []);
        assert.equal(
            f.target.combatStance.maneuver,
            'attack',
            'auxiliary conditional Evade keeps the offensive stance',
        );
        assert.equal(
            f.queue.filter(action => action.meta?.stanceEntry && action.effect.status === 'evade')
                .length,
            prone ? 1 : 0,
        );
    }
});
