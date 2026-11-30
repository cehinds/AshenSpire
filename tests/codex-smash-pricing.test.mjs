import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { applyGameProfileToContent, resolveGameProfile } from '../src/model/gameProfile.js';
import { loadGameProfileCatalog } from '../tools/game-config.mjs';
import {
    resolveGameAuthor,
    characterSettings,
    enemyAttributeOutcomes,
    enemyItemBonuses,
    enemyLevel,
    enemyPools,
} from '../engine/kernel/gameConfig.js';
import { CODEX_IDS } from '../tools/enemy-roster-table.mjs';
import { BlockBreakBonusActive } from '../src/model/combatMechanics.js';

const cards = JSON.parse(
    readFileSync(new URL('../games/ashenspire/packs/core/enemyCards.json', import.meta.url)),
);
const smashes = cards.filter(card =>
    CODEX_IDS.includes(card.id.split('.')[0]) && card.tags.includes('maneuver:smash')
);
const CODEX_SMASH_COUNT = 22;
const bands = new Map([[2, [5, 8]], [3, [15, 20]], [4, [25, 30]]]);

// One damage effect per Smash; the hit it deals and the Block it breaks, per hit.
const smashDamage = card => card.effects.filter(effect => effect.op === 'damage');
// Owner, 2026-11-20: a Smash breaks as much Block as it deals per hit,
// while the break bonus applies.
const breakMismatches = smashCards =>
    smashCards
        .filter(card => smashDamage(card)[0].breakBlock !== smashDamage(card)[0].amount)
        .map(card => card.id);
const profileContext = profile => ({ gameProfile: profile });

test('Codex Smashes keep a supported cost, an agreed face cost and one damage effect', () =>
{
    assert.equal(smashes.length, CODEX_SMASH_COUNT);
    for (const card of smashes)
    {
        assert.ok(bands.get(card.staminaCost), `${card.id}: supported Smash cost`);
        assert.equal(card.cost, card.staminaCost, `${card.id}: face and paid cost agree`);
        assert.equal(smashDamage(card).length, 1, card.id);
    }
});

test('Codex Smashes break their damage in Block only while the break bonus is on', () =>
{
    const shipped = resolveGameProfile('core');
    if (BlockBreakBonusActive(profileContext(shipped)))
    {
        const shippedMismatches = breakMismatches(smashes);
        assert.deepEqual(shippedMismatches, [], 'shipped Smashes break as much Block as they deal');
    }
    const poiseOn = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: { stagger: { poise: true } },
    });
    assert.equal(
        BlockBreakBonusActive(profileContext(poiseOn)),
        true,
        'Poise on turns the bonus on',
    );
    const [sample] = smashes;
    const matching = structuredClone(sample);
    smashDamage(matching)[0].breakBlock = smashDamage(matching)[0].amount;
    const mismatched = structuredClone(matching);
    mismatched.id = `${sample.id}.mismatched`;
    smashDamage(mismatched)[0].breakBlock = smashDamage(mismatched)[0].amount + 1;
    assert.deepEqual(breakMismatches([matching, mismatched]), [mismatched.id]);
});

test('Codex Smashes pay one Stamina more than the matching Attack damage tier', () =>
{
    for (const card of smashes)
    {
        // Owner, 2026-11-20: a Smash deals 2/3 of its tier's damage, so the band scales by 2/3.
        const [damage] = smashDamage(card);
        const amount = damage.amount * (damage.hits ?? 1);
        const [low, high] = bands.get(card.staminaCost).map(value => Math.round(value * 2 / 3));
        assert.ok(
            amount >= low && amount <= high,
            `${card.id}: ${amount} damage for ${card.staminaCost} Stamina`,
        );
    }
});

test('every Codex deck and phase reserve stays affordable with optional modules disabled', () =>
{
    const author = JSON.parse(
        readFileSync(new URL('../games/ashenspire/game.json', import.meta.url)),
    );
    const catalog = loadGameProfileCatalog();
    const optional = [
        'attribute-variance',
        'heal-rules',
        'stagger',
        'enemy-visibility',
        'enemy-relics',
        'card-pools',
        'deck-training',
        'reward-ranks',
    ];
    for (const disabled of [[], ...optional.map(id => [id]), optional])
    {
        const label = disabled.join(', ') || 'all enabled';
        const profile = resolveGameAuthor({
            ...author,
            modules: { ...author.modules, ...Object.fromEntries(disabled.map(id => [id, false])) },
        }, catalog);
        const settings = characterSettings(profile.modules);
        const byId = new Map(profile.content.cards.map(card => [card.id, card]));
        for (const enemy of profile.content.enemies.filter(row => CODEX_IDS.includes(row.id)))
        {
            const bonus = enemyItemBonuses(enemy, profile.content, profile.modules.gear);
            const pools = enemyAttributeOutcomes(enemy, settings).map(attributes =>
                enemyPools(
                    { ...enemy, resolvedAttributes: attributes },
                    settings,
                    enemyLevel(enemy, settings),
                    bonus,
                )
            );
            const sp = Math.min(...pools.map(pool => pool.sp)),
                mp = Math.min(...pools.map(pool => pool.mp));
            for (
                const id of [
                    ...enemy.defaultDeck,
                    ...(enemy.unlockCards || []),
                    ...(enemy.firstCard ? [enemy.firstCard] : []),
                ]
            )
            {
                const card = byId.get(id);
                const context = `${label}: ${enemy.id}, ${id}`;
                assert.ok(card, `${context} resolves`);
                assert.ok(
                    card.staminaCost <= sp,
                    `${context} costs ${card.staminaCost} of ${sp} Stamina`,
                );
                assert.ok(card.manaCost <= mp, `${context} costs ${card.manaCost} of ${mp} Mana`);
            }
        }
    }
});

test('Core projects the repriced Smash costs and damage into real enemy moves', () =>
{
    const profile = resolveGameProfile('core');
    const projected = applyGameProfileToContent(contentBundle, profile);
    for (const card of smashes)
    {
        const id = card.id.split('.')[0];
        const authored = profile.content.enemies.find(enemy => enemy.id === id);
        const moveId = authored.cardHints[card.id].legacyMove;
        const move = projected.enemies.find(enemy => enemy.id === id).moves[moveId];
        assert.equal(move.sp, card.staminaCost, `${card.id}: runtime price`);
        assert.equal(
            move.damage,
            card.effects.find(effect => effect.op === 'damage').amount,
            `${card.id}: runtime damage`,
        );
    }
});
