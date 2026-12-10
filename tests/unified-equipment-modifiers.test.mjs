import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyEntityModifiers,
    ApplyPoolModifiersToEntity,
    EffectiveEntityAttributes,
    EvaluateEquipmentBudget,
    MODIFIER_TARGET,
    ResolveRetainAction,
} from '../src/model/entityModifiers.js';
import { LiveAttribute } from '../src/engine/liveStats.js';
import { evalPredicate, emitEvent } from '../src/engine/triggers.js';
import { computeBlockGain } from '../src/engine/actions.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { ProfileDamageOffense } from '../src/model/profileDamageOffense.js';
import { mountProperties } from '../src/engine/properties.js';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';

function makeContext(playerOverrides = {})
{
    const ctx = {
        queue: [],
        eventLog: [],
        triggerState: new Map(),
        propertyMounts: {},
        registries: {
            stances: { get: () => ({ hooks: [] }) },
            statuses: { get: () => ({ hooks: [] }) },
            enemies: { get: () => ({ phases: [] }) },
            propertyRules: { has: () => false, get: () => null },
            derivedStatRules: {
                combatScaling: {
                    damage: { base: 0, might: 1 },
                    block: { base: 0 },
                },
            },
        },
        gameProfile: {
            foundation: { mode: 'configured' },
            modules: {
                stagger: { poise: false },
                stats: { combatRatings: false },
                effects: { mode: 'configured', baseDamageMultiplier: 1 },
                stances: { mode: 'configured' },
                defenses: { mode: 'configured', include: ['block'] },
                cards: { mode: 'configured', handBase: 4, handAttribute: null, handPointsPerIncrease: 1 },
            },
        },
        player: {
            id: 'player',
            kind: 'player',
            alive: true,
            stanceId: null,
            statuses: {},
            attributes: { might: 0, agility: 0, con: 1, mind: 0 },
            maxHp: 50,
            hp: 50,
            maxStamina: 3,
            energyMax: 3,
            stamina: 3,
            energy: 3,
            maxMana: 1,
            mana: 1,
            drawPerTurn: 4,
            ...playerOverrides,
        },
        drawPerTurn: 4,
        enemies: [{ id: 'enemy1', kind: 'enemy', alive: true, statuses: {}, enemyId: 'dummy' }],
    };
    ctx.enqueue = (action) => ctx.queue.push(action);
    ctx.evalPredicate = (pred, pctx) => evalPredicate(ctx, pred, pctx);
    return ctx;
}

const OFFENSE_READERS = {
    getAdd: () => 0,
    AttackDamageMultiplier: () => 1,
    FluxMultiplier: () => 1,
    StanceWeaknessMultiplier: () => 1,
    ElementReceiptStages: () => null,
    defensiveCombatStance: () => ({}),
    hitWeaknessTriggers: () => [],
    matchingHitWeaknesses: () => [],
    weaknessLabel: () => '',
};

test('Example 1 — Heavy armor: -1 SP, +2 Block gained (budget = +1)', () =>
{
    const heavyArmor = {
        modifiers: [
            { target: 'pool.stamina', delta: -1 },
            { target: 'calc.blockGained', delta: 2 },
        ],
    };
    assert.deepEqual(EvaluateEquipmentBudget(heavyArmor), {
        effectCount: 2,
        netBudget: 1,
        hasDrawback: true,
        hasCondition: false,
        valid: true,
    });

    const ctx = makeContext();
    mountProperties(ctx, { kind: 'armour', id: 'heavyArmor', ownerKey: 'player', tagIds: [], ...heavyArmor });
    ApplyPoolModifiersToEntity(ctx, ctx.player, (p) => ctx.evalPredicate(p, { owner: ctx.player }));
    assert.equal(ctx.player.maxStamina, 2);
    assert.equal(computeBlockGain(ctx, ctx.player, 5, { id: 'fixtureBlock' }), 7);
});

test('Example 2 & 3 — Greatsword (-1 draw, +2 might) and Scepter (+1 MP, -1 might)', () =>
{
    const greatsword = {
        modifiers: [
            { target: 'pool.draw', delta: -1 },
            { target: 'stat.might', delta: 2 },
        ],
    };
    const scepter = {
        modifiers: [
            { target: 'pool.mana', delta: 1 },
            { target: 'stat.might', delta: -1 },
        ],
    };
    assert.equal(EvaluateEquipmentBudget(greatsword).valid, true);
    assert.equal(EvaluateEquipmentBudget(scepter).valid, true);

    const ctx = makeContext();
    mountProperties(ctx, { kind: 'armament', id: 'greatsword', ownerKey: 'player', tagIds: [], ...greatsword });
    ApplyPoolModifiersToEntity(ctx, ctx.player, (p) => ctx.evalPredicate(p, { owner: ctx.player }));
    assert.equal(ctx.player.drawPerTurn, 3);
    assert.equal(profileHandSize(ctx), 3);
    assert.equal(LiveAttribute(ctx.player, 'might', ctx), 2);

    const hit = ProfileDamageOffense(ctx, ctx.player, ctx.enemies[0], 6, { combatProfile: { camp: 'physical' } }, OFFENSE_READERS);
    assert.equal(hit.raw, 8, '6 base + 2 might from greatsword');

    const ctx2 = makeContext({ attributes: { might: 2, agility: 0, con: 0, mind: 1 } });
    mountProperties(ctx2, { kind: 'armament', id: 'scepter', ownerKey: 'player', tagIds: [], ...scepter });
    ApplyPoolModifiersToEntity(ctx2, ctx2.player, (p) => ctx2.evalPredicate(p, { owner: ctx2.player }));
    assert.equal(ctx2.player.maxMana, 2);
    assert.equal(LiveAttribute(ctx2.player, 'might', ctx2), 1);
});

test('Example 4 & 7 — Bleed sword (on damageDealt + melee -> +1 bleed) and Turn-start block armor', () =>
{
    const bleedSword = {
        triggers: [{
            on: 'damageDealt',
            if: { p: 'cardTagIs', tag: 'melee' },
            do: [{ op: 'applyStatus', target: 'target', status: 'bleed', stacks: 1 }],
        }],
    };
    const blockArmor = {
        triggers: [{
            on: 'playerTurnStart',
            do: [{ op: 'block', target: 'self', amount: 1 }],
        }],
    };
    assert.equal(EvaluateEquipmentBudget(bleedSword).valid, true);
    assert.equal(EvaluateEquipmentBudget(blockArmor).valid, true);

    const ctx = makeContext();
    mountProperties(ctx, { kind: 'armament', id: 'bleedSword', ownerKey: 'player', tagIds: [], ...bleedSword });
    mountProperties(ctx, { kind: 'armour', id: 'blockArmor', ownerKey: 'player', tagIds: [], ...blockArmor });

    emitEvent(ctx, 'damageDealt', { sourceId: 'player', targetId: 'enemy1', cardTags: ['melee'] });
    assert.equal(ctx.queue.some((a) => a.effect?.op === 'applyStatus' && a.effect?.status === 'bleed' && a.effect?.stacks === 1), true);

    ctx.queue.length = 0;
    emitEvent(ctx, 'damageDealt', { sourceId: 'player', targetId: 'enemy1', cardTags: ['spell'] });
    assert.equal(ctx.queue.length, 0, 'spell hit does not trigger melee bleed sword');

    emitEvent(ctx, 'playerTurnStart', {});
    assert.equal(ctx.queue.some((a) => a.effect?.op === 'block' && a.effect?.amount === 1), true);
});

test('Example 5 & 6 — Shield (+1 block in guard stance) and Hammer (+1 might in smash stance)', () =>
{
    const shield = {
        modifiers: [{ target: 'calc.blockGained', delta: 1, if: { p: 'inStance', stance: 'fixtureGuard' } }],
    };
    const hammer = {
        modifiers: [{ target: 'stat.might', delta: 1, if: { p: 'inStance', stance: 'smash' } }],
    };
    assert.equal(EvaluateEquipmentBudget(shield).valid, true);
    assert.equal(EvaluateEquipmentBudget(hammer).valid, true);

    const ctx = makeContext({ stanceId: 'fixtureGuard' });
    mountProperties(ctx, { kind: 'armament', id: 'shield', ownerKey: 'player', tagIds: [], ...shield });
    mountProperties(ctx, { kind: 'armament', id: 'hammer', ownerKey: 'player', tagIds: [], ...hammer });

    assert.equal(computeBlockGain(ctx, ctx.player, 5, { id: 'fixtureBlock' }), 6, 'shield +1 block in guard stance');
    assert.equal(LiveAttribute(ctx.player, 'might', ctx), 0, 'hammer inactive outside smash stance');

    ctx.player.stanceId = 'smash';
    assert.equal(computeBlockGain(ctx, ctx.player, 5, { id: 'fixtureBlock' }), 5, 'shield inactive outside guard stance');
    assert.equal(LiveAttribute(ctx.player, 'might', ctx), 1, 'hammer +1 might in smash stance');
    const smashHit = ProfileDamageOffense(ctx, ctx.player, ctx.enemies[0], 6, { combatProfile: { camp: 'physical' } }, OFFENSE_READERS);
    assert.equal(smashHit.raw, 7, '6 base + 1 might from hammer in smash stance');
});

test('Example 8 & 9 — Grimoire #1 (+1 draw: 4 -> 5) and Grimoire #2 (end of turn retain choose max 1 spell, stacking)', () =>
{
    const drawGrimoire = {
        modifiers: [{ target: 'pool.draw', delta: 1 }],
    };
    const retainGrimoire = {
        triggers: [{
            on: 'playerTurnEnd',
            do: [{ op: 'retain', amount: 1, tag: 'spell', choose: true }],
        }],
    };

    const ctx = makeContext();
    mountProperties(ctx, { kind: 'relic', id: 'drawGrimoire', ownerKey: 'player', tagIds: [], ...drawGrimoire });
    assert.equal(profileHandSize(ctx), 5, 'draw 4 becomes 5 with draw grimoire');

    const hand = [
        { instanceId: 'c1', tags: ['melee'] },
        { instanceId: 'c2', tags: ['camp:spell'] },
        { instanceId: 'c3', tags: ['spell'] },
    ];
    ctx.retainChoiceIds = ['c3', 'c2'];
    ResolveRetainAction(ctx, ctx.player, hand, { tag: 'spell', choose: true }, 1);
    assert.deepEqual(ctx.player.combatRetainedCards, ['c3']);
    assert.deepEqual(ctx.player.combatRetainAllowances, [{ tag: 'spell', max: 1 }]);

    // A second retain trigger stacks max from 1 -> 2 and retains the second chosen spell.
    ResolveRetainAction(ctx, ctx.player, hand, { tag: 'spell', choose: true }, 1);
    assert.deepEqual(ctx.player.combatRetainedCards, ['c3', 'c2']);
    assert.deepEqual(ctx.player.combatRetainAllowances, [{ tag: 'spell', max: 2 }]);
});

test('Example 10 — Cloak reduces incoming damage from effects with spell tag by 1', () =>
{
    const spellCloak = {
        modifiers: [{ target: 'calc.incomingDamage', delta: -1, if: { p: 'cardTagIs', tag: 'spell' } }],
    };
    assert.equal(EvaluateEquipmentBudget(spellCloak).valid, true);

    const ctx = makeContext();
    mountProperties(ctx, { kind: 'armour', id: 'spellCloak', ownerKey: 'player', tagIds: [], ...spellCloak });

    const spellIncoming = ApplyEntityModifiers(
        ctx,
        ctx.player,
        MODIFIER_TARGET.incomingDamage,
        5,
        (pred) => ctx.evalPredicate(pred, { owner: ctx.player, event: { cardTags: ['spell'] } }),
    );
    const meleeIncoming = ApplyEntityModifiers(
        ctx,
        ctx.player,
        MODIFIER_TARGET.incomingDamage,
        5,
        (pred) => ctx.evalPredicate(pred, { owner: ctx.player, event: { cardTags: ['melee'] } }),
    );
    assert.equal(spellIncoming, 4);
    assert.equal(meleeIncoming, 5);
});

test('Score Studio contentEditor exposes Equipment & gear section with modifiers and triggers', () =>
{
    const sections = ResolveSections(EDITOR_CONFIG);
    const equipment = sections.find((s) => s.id === 'weapons');
    const relics = sections.find((s) => s.id === 'relics');
    assert.ok(equipment, 'weapons section exists');
    assert.ok(equipment.join.homes.gear.file.endsWith('/packs/core/gear.json'));
    assert.ok(equipment.fields.some((f) => f.path === 'gear.modifiers'));
    assert.ok(equipment.fields.some((f) => f.path === 'gear.triggers'));
    assert.ok(relics.fields.some((f) => f.path === 'modifiers'));
    assert.ok(relics.fields.some((f) => f.path === 'eventTriggers'));
});

test('Review hardening: real hand instances, Ethereal exclusion, co-op playerKey, mul/set ops, and floor-clamp idempotence', () =>
{
    const ctx = makeContext({ maxStamina: 1, stamina: 1, energyMax: 1, energy: 1 });
    ctx.playerKey = 'seat-1';
    mountProperties(ctx, {
        kind: 'armour',
        id: 'heavyMinus2',
        ownerKey: 'seat-1',
        tagIds: [],
        modifiers: [{ target: 'pool.stamina', delta: -2 }],
    });
    ApplyPoolModifiersToEntity(ctx, ctx.player, (p) => ctx.evalPredicate(p, { owner: ctx.player }));
    assert.equal(ctx.player.maxStamina, 0, 'clamped to 0 with -2 SP on 1 base SP');
    delete ctx.propertyMounts['seat-1'];
    ApplyPoolModifiersToEntity(ctx, ctx.player, (p) => ctx.evalPredicate(p, { owner: ctx.player }));
    assert.equal(ctx.player.maxStamina, 1, 'restores exact base 1 SP without floor-clamp inflation');

    // Non-add ops (mul / set) work on LiveAttribute.
    mountProperties(ctx, {
        kind: 'relic',
        id: 'doubleMight',
        ownerKey: 'seat-1',
        tagIds: [],
        modifiers: [{ target: 'stat.might', op: 'mul', delta: 2 }],
    });
    ctx.player.attributes.might = 3;
    assert.equal(LiveAttribute(ctx.player, 'might', ctx), 6);

    // Real hand instances resolve definitions and skip Ethereal cards.
    const defs = new Map([
        ['etherealSpell', { id: 'etherealSpell', tags: ['spell'], keywords: ['ethereal'] }],
        ['realSpell', { id: 'realSpell', tags: ['camp:spell'], keywords: [] }],
    ]);
    const hand = [
        { instanceId: 'i1', cardId: 'etherealSpell' },
        { instanceId: 'i2', cardId: 'realSpell' },
    ];
    const kept = ResolveRetainAction(ctx, ctx.player, hand, { tag: 'spell', choose: true }, 1, (c) => defs.get(c.cardId));
    assert.deepEqual(kept.map((c) => c.instanceId), ['i2'], 'skips Ethereal and retains real spell instance');
});
