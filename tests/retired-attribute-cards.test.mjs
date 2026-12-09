// Card sites that read an attribute by a retired id (strength, dexterity, intelligence, wisdom)
// must resolve it by channel role instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    projectGameCard,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import {
    ActiveAttributeIds,
    AttributeShortLabel,
    PrimaryChannelAttribute,
} from '../src/model/attributeCatalog.js';
import { attributeRules } from '../src/content/generated/attributeRules.js';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';
import {
    rollUpgradeOptions,
    UpgradeCategoryOf,
    UpgradeKindFamily,
    upgradeStepRng,
} from '../src/model/cardUpgradeSteps.js';
import { UpgradeEffectWords } from '../src/ui/models/CardUpgradeModel.js';
import { staticCardTokens } from '../src/model/playingCard.js';
import { cardsHandAttribute } from '../src/model/creationBrief.js';

const PROFILE_SPEC = { formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} };
const PHYSICAL_CHANNEL = 'ar';
const FINESSE_CHANNEL = 'dr';
const PHYSICAL_CARD = 'core.strike';
const BLOCK_CARD = 'core.defend';
const RAISED = 6;

const core = resolveGameProfile(PROFILE_SPEC);
const registries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, core)),
    core,
);

function zeroAttributes()
{
    return Object.fromEntries(ActiveAttributeIds(registries).map(id => [id, 0]));
}

function tokensWith(cardId, attributeId, value)
{
    const face = projectGameCard({ gameProfile: core }, { instanceId: 'i', cardId });
    const faceAttributes = { ...zeroAttributes(), [attributeId]: value };
    return staticCardTokens(face, registries, { gameProfile: core, faceAttributes });
}

test('a physical face adds the physical role attribute', () =>
{
    const attributeId = PrimaryChannelAttribute(PHYSICAL_CHANNEL, registries);
    const raised = tokensWith(PHYSICAL_CARD, attributeId, RAISED);
    const base = tokensWith(PHYSICAL_CARD, attributeId, 0);
    assert.ok(raised.damage > base.damage);
});

test('a block face adds the finesse role attribute', () =>
{
    const attributeId = PrimaryChannelAttribute(FINESSE_CHANNEL, registries);
    const raised = tokensWith(BLOCK_CARD, attributeId, RAISED);
    const base = tokensWith(BLOCK_CARD, attributeId, 0);
    assert.ok(raised.block > base.block);
});

test('the default hand attribute is a live attribute', () =>
{
    const handAttribute = cardsHandAttribute({}, registries);
    assert.ok(ActiveAttributeIds(registries).includes(handAttribute));
});

test('an authored hand attribute is kept', () =>
{
    const authored = ActiveAttributeIds(registries)[0];
    assert.equal(cardsHandAttribute({ handAttribute: authored }, registries), authored);
});

test('an upgrade boost names the live attribute by its short label', () =>
{
    const attributeId = ActiveAttributeIds(registries)[0];
    const card = { effects: [{ op: 'changeAttribute', attribute: attributeId, amount: 2 }] };
    const words = UpgradeEffectWords(registries, card);
    assert.ok(words.includes(AttributeShortLabel(attributeId, registries)));
});

test('an upgrade boost saved on a retired id names its heir', () =>
{
    const [migration] = attributeRules.migrations;
    const [retiredId] = migration.from;
    const card = { effects: [{ op: 'changeAttribute', attribute: retiredId, amount: 2 }] };
    const words = UpgradeEffectWords(registries, card);
    assert.ok(words.includes(AttributeShortLabel(migration.to, registries)));
});

const BOOST_KIND = 'fx:boost';
const BOOST_FX = 'boost';
const ROLL_COUNT = 400;
const ROLL_SEED_LABEL = 'retired-attribute-cards';
const SHARED_HEIR_MIGRATION = attributeRules.migrations.find(entry => entry.from.length > 1);
const cards = ReadResolvedContent('games/ashenspire/packs/core/cards.json');
const cardById = id => cards.find(card => card.id === id);

function rolledBoosts(cardId)
{
    const card = cardById(cardId);
    const boosts = [];
    for (let seed = 0; seed < ROLL_COUNT; seed += 1)
    {
        const rng = upgradeStepRng(seed, ROLL_SEED_LABEL, 0);
        boosts.push(...rollUpgradeOptions(card, [], 0, rng, {}, 1)
            .filter(step => step.k === 'fx' && step.fx === BOOST_FX));
    }
    return boosts;
}

test('a rolled attribute boost names a live attribute', () =>
{
    const boosts = rolledBoosts(PHYSICAL_CARD);
    assert.ok(boosts.length > 0);
    const active = ActiveAttributeIds(registries);
    assert.ok(boosts.every(step => active.includes(step.stat)));
});

test('a boost of the shared heir attribute is a magic upgrade', () =>
{
    const magic = UpgradeCategoryOf(BOOST_KIND, { stat: SHARED_HEIR_MIGRATION.to }, {});
    const physicalStat = PrimaryChannelAttribute(PHYSICAL_CHANNEL, registries);
    const physical = UpgradeCategoryOf(BOOST_KIND, { stat: physicalStat }, {});
    assert.equal(magic, 'magic');
    assert.equal(physical, 'physical');
});

test('a boost step with a defense side keeps its own family', () =>
{
    const stat = SHARED_HEIR_MIGRATION.to;
    const damage = UpgradeKindFamily(BOOST_KIND, { stat, side: 'damage' });
    const defense = UpgradeKindFamily(BOOST_KIND, { stat, side: 'defense' });
    assert.notEqual(damage, defense);
});
