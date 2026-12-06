import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AttributeIdsOf } from '../src/model/attributeIds.js';
import { CombatRatingsEnabled, PoiseEnabled } from '../src/model/simpleCombatFlags.js';
import {
    CombatScalingValue,
    derivedStatRuleProblems,
    statRowValue,
} from '../src/model/derivedStats.js';
import { IsClassDisabled, gameProfileClassAvailable } from '../src/model/gameProfileRun.js';
import { profileClassChoiceIds } from '../src/ui/models/ProfileClassChoiceModel.js';
import {
    ApplyEntityModifiers,
    ApplyPoolModifiersToEntity,
    EvaluateEquipmentBudget,
    MODIFIER_TARGET,
    ResolveRetainAction,
} from '../src/model/entityModifiers.js';
import { ProfileDamageOffense } from '../src/model/profileDamageOffense.js';
import { computeBlockGain } from '../src/engine/actions.js';
import { profileHandSize } from '../src/engine/gameProfileCombat.js';
import { LiveAttribute } from '../src/engine/liveStats.js';
import { evalPredicate, emitEvent } from '../src/engine/triggers.js';
import { mountProperties } from '../src/engine/properties.js';
import {
    PreviewRefactor,
    RefactorCards,
    RefactorCharacters,
    RefactorDerivedStatRules,
    RefactorEquipment,
} from '../tools/score-studio/studio/contentRefactorModel.js';
import { reaverCards } from '../src/content/generated/cards/reaverCards.js';
import { rogueCards } from '../src/content/generated/cards/rogueCards.js';
import { starseerCards } from '../src/content/generated/cards/starseerCards.js';
import { colorlessCards } from '../src/content/generated/cards/colorlessCards.js';

const PRESET = JSON.parse(readFileSync(
    new URL('../docs/handoffs/four-stat-ruleset-preset.json', import.meta.url),
    'utf8',
));

test('End-to-end 4-stat redesign preset validates cleanly with zero code edits', () =>
{
    const attrIds = AttributeIdsOf(PRESET.attributes);
    assert.deepEqual(attrIds, ['might', 'agility', 'con', 'mind']);

    const problems = derivedStatRuleProblems(PRESET.derivedStatRules, { attributeIds: attrIds });
    assert.deepEqual(problems, []);

    const profile = {
        id: 'four-stat-test',
        foundation: { mode: 'configured' },
        modules: {
            ...PRESET.systemModules,
            'class-selection': { mode: 'configured' },
            cards: { mode: 'configured', ...PRESET.coreStats },
        },
        content: {
            classes: Object.entries(PRESET.playerClasses).map(([id, row]) => ({
                id,
                enabled: row.enabled,
                attributes: row.attributes,
            })),
            classUnlocks: PRESET.classUnlocks,
        },
    };
    const subject = { gameProfile: profile };

    assert.equal(PoiseEnabled(subject), false);
    assert.equal(CombatRatingsEnabled(subject), false);

    for (const id of ['reaver', 'rogue', 'starseer'])
    {
        const sum = Object.values(PRESET.playerClasses[id].attributes).reduce((a, b) => a + b, 0);
        assert.equal(sum, 1, `${id} starts with total 1 stat point`);
        assert.equal(IsClassDisabled(subject, id), false);
        assert.equal(gameProfileClassAvailable(subject, {}, id), true);
    }
    assert.equal(PRESET.playerClasses.reaver.attributes.con, 1);
    assert.equal(PRESET.playerClasses.rogue.attributes.agility, 1);
    assert.equal(PRESET.playerClasses.starseer.attributes.mind, 1);
    assert.equal(IsClassDisabled(subject, 'herald'), true);
    assert.equal(gameProfileClassAvailable(subject, {}, 'herald'), false);
    const available = profileClassChoiceIds(
        ['reaver', 'rogue', 'starseer', 'herald'],
        PRESET.classUnlocks,
        (id) => gameProfileClassAvailable(subject, {}, id),
    );
    assert.deepEqual(available, ['reaver', 'rogue', 'starseer']);

    const hpVal = statRowValue(PRESET.derivedStatRules.rules.hp, {
        attributes: PRESET.playerClasses.reaver.attributes,
        level: 1,
    }).value;
    const spVal = statRowValue(PRESET.derivedStatRules.rules.stamina, {
        attributes: PRESET.playerClasses.rogue.attributes,
        level: 1,
    }).value;
    const mpVal = statRowValue(PRESET.derivedStatRules.rules.mana, {
        attributes: PRESET.playerClasses.starseer.attributes,
        level: 1,
    }).value;
    assert.equal(hpVal, 50);
    assert.equal(spVal, 4);
    assert.equal(mpVal, 2);
    assert.equal(
        CombatScalingValue(PRESET, 'damage', { might: 3, agility: 0, con: 0, mind: 0 }, 1),
        3,
    );

    const hand = profileHandSize({
        gameProfile: profile,
        attributes: { mind: 10, intelligence: 10 },
        player: { id: 'player' },
    });
    assert.equal(hand, 4);
});

test('Bulk contentRefactor migrates all shipped cards away from Poise and old stat names', () =>
{
    const shippedCards = [...reaverCards, ...rogueCards, ...starseerCards, ...colorlessCards];
    const preview = PreviewRefactor(shippedCards, [], PRESET.refactorPlan);
    assert.ok(preview.changedCards > 0, 'refactor touches cards with poise or old stat buffs');
    assert.ok(preview.effectsRemoved > 0, 'poise effects are removed');

    const result = RefactorCards(shippedCards, PRESET.refactorPlan);
    assert.equal(result.changedIndices.length, result.changedCards);
    const bannedOps = new Set(PRESET.refactorPlan.removeOps);
    const oldAttrs = new Set(Object.keys(PRESET.refactorPlan.renameAttributes));
    const oldStatuses = new Set(Object.keys(PRESET.refactorPlan.renameStatuses));
    for (const card of result.cards)
    {
        for (const eff of [...(card.effects || []), ...(card.upgrade?.effects || [])])
        {
            assert.equal(bannedOps.has(eff?.op), false, `${card.id} has no remaining ${eff?.op}`);
            if (eff?.op === 'changeAttribute')
            {
                assert.equal(oldAttrs.has(eff.attribute), false, `${card.id} remapped attr`);
            }
            if (eff?.op === 'applyStatus' || eff?.op === 'removeStatus' || eff?.op === 'buildup')
            {
                assert.equal(oldStatuses.has(eff.status), false, `${card.id} remapped status`);
            }
        }
        const templates = [
            card.textTemplate,
            card.faceTemplate,
            card.upgrade?.textTemplate,
            card.upgrade?.faceTemplate,
        ].filter(Boolean);
        for (const tmpl of templates)
        {
            const rawText = typeof tmpl === 'string' ? tmpl : JSON.stringify(tmpl);
            for (const oldKey of oldAttrs)
            {
                assert.equal(rawText.includes(`{${oldKey}}`), false, `${card.id} remapped {${oldKey}}`);
            }
        }
    }

    const charResult = RefactorCharacters([
        {
            id: 'reaver',
            stats: {
                attributes: { strength: 2, dexterity: 1, constitution: 1, wisdom: 1, intelligence: 1 },
                attributePriority: ['strength', 'constitution'],
            },
        },
        { id: 'flat', attributes: { wisdom: 2 }, attributePriority: ['wisdom'] },
    ], PRESET.refactorPlan);
    assert.equal(charResult.changedCharacters, 2);
    assert.deepEqual(
        charResult.characters[0].stats.attributes,
        { might: 2, agility: 1, con: 1, mind: 2 },
    );
    assert.deepEqual(charResult.characters[1].attributes, { mind: 2 });

    const ruleResult = RefactorDerivedStatRules({
        rules: {
            hp: { base: 40, constitution: 10 },
            stamina: { base: 3, dexterity: 1 },
            mana: { base: 1, wisdom: 2, mind: 3 },
        },
        combatScaling: { damage: { base: 0, strength: 1 } },
    }, PRESET.refactorPlan);
    assert.equal(ruleResult.changedRows, 4);
    assert.equal(ruleResult.doc.rules.hp.con, 10);
    assert.equal(ruleResult.doc.rules.stamina.agility, 1);
    assert.equal(ruleResult.doc.rules.mana.mind, 5, 'key order accumulates without overwriting');
    assert.equal(ruleResult.doc.combatScaling.damage.might, 1);

    // Supports both direct equipment entries and Score Studio item roster wrappers (entry.raw).
    const equipResult = RefactorEquipment([
        {
            id: 'sword',
            modifiers: [{ target: 'stat.strength', delta: 2 }],
            triggers: [{
                on: 'damageDealt',
                do: [
                    { op: 'poiseDamage', amount: 2 },
                    { op: 'applyStatus', status: 'bleed', stacks: 1 },
                ],
            }],
        },
        {
            key: 'armor:plate',
            raw: {
                id: 'plate',
                modifiers: [{ target: 'stat.constitution', delta: 1 }],
                tags: ['legacyTag'],
            },
        },
    ], { ...PRESET.refactorPlan, removeTags: ['legacyTag'] });
    assert.equal(equipResult.changedItems, 2);
    assert.equal(equipResult.items[0].modifiers[0].target, 'stat.might');
    assert.equal(equipResult.items[0].triggers[0].do.length, 1);
    assert.equal(equipResult.items[1].raw.modifiers[0].target, 'stat.con');
    assert.deepEqual(equipResult.items[1].raw.tags, []);

    // Null and malformed plans never throw.
    assert.equal(PreviewRefactor(shippedCards, [], null).totalChanged, 0);
    assert.equal(PreviewRefactor(shippedCards, [], { removeOps: 123 }).totalChanged, 0);
});

test('All 10 preset equipment pieces satisfy 0..2 budget rules and execute in combat', () =>
{
    assert.equal(PRESET.equipment.length, 10);
    for (const item of PRESET.equipment)
    {
        const budget = EvaluateEquipmentBudget(item, PRESET.equipmentBudget);
        assert.equal(budget.valid, true, `${item.id} satisfies budget`);
    }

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
            derivedStatRules: PRESET.derivedStatRules,
        },
        gameProfile: {
            foundation: { mode: 'configured' },
            modules: {
                ...PRESET.systemModules,
                effects: { mode: 'configured', baseDamageMultiplier: 1 },
                stances: { mode: 'configured' },
                defenses: { mode: 'configured', include: ['block'] },
                cards: { mode: 'configured', ...PRESET.coreStats },
            },
        },
        player: {
            id: 'player',
            kind: 'player',
            alive: true,
            stanceId: 'smash',
            statuses: {},
            attributes: { ...PRESET.playerClasses.reaver.attributes },
            maxHp: 50,
            hp: 50,
            maxStamina: 3,
            energyMax: 3,
            stamina: 3,
            energy: 3,
            maxMana: 1,
            mana: 1,
            drawPerTurn: 4,
        },
        drawPerTurn: 4,
        enemies: [{ id: 'enemy1', kind: 'enemy', alive: true, statuses: {}, enemyId: 'dummy' }],
    };
    ctx.enqueue = (a) => ctx.queue.push(a);
    ctx.evalPredicate = (pred, pctx) => evalPredicate(ctx, pred, pctx);

    const byId = Object.fromEntries(PRESET.equipment.map((item) => [item.id, item]));
    mountProperties(ctx, {
        ...byId.heavyArmor,
        kind: 'armour',
        id: 'heavyArmor',
        ownerKey: 'player',
        tagIds: [],
    });
    mountProperties(ctx, {
        ...byId.smashHammer,
        kind: 'armament',
        id: 'smashHammer',
        ownerKey: 'player',
        tagIds: [],
    });
    ApplyPoolModifiersToEntity(ctx, ctx.player, (p) => ctx.evalPredicate(p, { owner: ctx.player }));

    assert.equal(ctx.player.maxStamina, 2, 'Heavy armor reduces SP by 1');
    assert.equal(computeBlockGain(ctx, ctx.player, 4, { id: 'fixtureBlock' }), 6);
    assert.equal(LiveAttribute(ctx.player, 'might', ctx), 1);

    const spellHit = ProfileDamageOffense(
        ctx,
        ctx.player,
        ctx.enemies[0],
        5,
        { combatProfile: { camp: 'spell' }, magicShare: 1 },
        {
            getAdd: () => 0,
            AttackDamageMultiplier: () => 1,
            FluxMultiplier: () => 1,
            StanceWeaknessMultiplier: () => 1,
            ElementReceiptStages: () => null,
            defensiveCombatStance: () => ({}),
            hitWeaknessTriggers: () => [],
            matchingHitWeaknesses: () => [],
            weaknessLabel: () => '',
            evalPredicate: ctx.evalPredicate,
        },
    );
    assert.equal(spellHit.raw, 6, 'Magic damage scales with Might (5 base + 1 Might)');

    mountProperties(ctx, {
        ...byId.retainSpellGrimoire,
        kind: 'relic',
        id: 'retainSpellGrimoire',
        ownerKey: 'player',
        tagIds: [],
    });
    emitEvent(ctx, 'playerTurnEnd', {});
    const hasRetain = ctx.queue.some(
        (a) => a.effect?.op === 'retain' && a.effect?.tag === 'spell' && a.effect?.choose === true,
    );
    assert.equal(hasRetain, true);

    const kept = ResolveRetainAction(
        ctx,
        ctx.player,
        [{ instanceId: 's1', tags: ['spell'] }, { instanceId: 'm1', tags: ['melee'] }],
        { tag: 'spell', choose: true },
        1,
    );
    assert.deepEqual(kept.map((c) => c.instanceId), ['s1']);

    mountProperties(ctx, {
        ...byId.spellCloak,
        kind: 'armour',
        id: 'spellCloak',
        ownerKey: 'player',
        tagIds: [],
    });
    const reduced = ApplyEntityModifiers(
        ctx,
        ctx.player,
        MODIFIER_TARGET.incomingDamage,
        4,
        (pred) => ctx.evalPredicate(pred, { owner: ctx.player, event: { cardTags: ['spell'] } }),
    );
    assert.equal(reduced, 3, 'Spell cloak reduces incoming spell damage by 1');
});
