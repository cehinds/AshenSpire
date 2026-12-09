// Card sites that read an attribute by a retired id must resolve it by channel role or heir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/retired-attribute-cards.json' with { type: 'json' };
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
    AttributeHeir,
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
import { attributeCardModels, CardsHandAttribute } from '../src/model/creationBrief.js';
import { spellTraditions } from '../src/content/generated/spellTraditions.js';
import { staticCardTokens } from '../src/model/playingCard.js';

const { names, roles, channels, cardOps, cardTypes, boost, sides, categories } = fixture;
const core = resolveGameProfile(fixture.profile);
const registries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, core)),
    core,
);
const cards = ReadResolvedContent(fixture.cardsFile);
const sharedHeirMigration = attributeRules.migrations.find(
    entry => entry.from.length > fixture.sharedHeirMigrationMinimum,
);

function plainCardId(role)
{
    const plain = cards.find(entry =>
        entry.type === cardTypes[role]
        && entry.effects?.length === 1
        && entry.effects[0].op === cardOps[role]);
    return plain.id;
}

function zeroAttributes()
{
    return Object.fromEntries(ActiveAttributeIds(registries).map(id => [id, 0]));
}

function tokensWith(cardId, attributeId, value)
{
    const face = projectGameCard({ gameProfile: core }, { instanceId: cardId, cardId });
    const faceAttributes = { ...zeroAttributes(), [attributeId]: value };
    return staticCardTokens(face, registries, { gameProfile: core, faceAttributes });
}

function rolledBoosts(cardId)
{
    const card = cards.find(entry => entry.id === cardId);
    const boosts = [];
    for (let seed = 0; seed < fixture.rollCount; seed += 1)
    {
        const rng = upgradeStepRng(seed, fixture.rollSeedLabel, 0);
        const options = rollUpgradeOptions(card, [], 0, rng, {}, 1);
        boosts.push(...options.filter(step => step.fx === boost.fx));
    }
    return boosts;
}

function changeCard(attribute)
{
    const effect = { op: fixture.effectOps.change, attribute, amount: fixture.bonusAmount };
    return { effects: [effect] };
}

test(names.physicalFace, () =>
{
    const attributeId = PrimaryChannelAttribute(channels.physical, registries);
    const raised = tokensWith(plainCardId(roles.physical), attributeId, fixture.raised);
    const base = tokensWith(plainCardId(roles.physical), attributeId, 0);
    assert.ok(raised.damage > base.damage);
});

test(names.blockFace, () =>
{
    const attributeId = PrimaryChannelAttribute(channels.finesse, registries);
    const raised = tokensWith(plainCardId(roles.block), attributeId, fixture.raised);
    const base = tokensWith(plainCardId(roles.block), attributeId, 0);
    assert.ok(raised.block > base.block);
});

test(names.defaultHand, () =>
{
    const handAttribute = CardsHandAttribute({}, registries);
    assert.ok(ActiveAttributeIds(registries).includes(handAttribute));
});

test(names.authoredHand, () =>
{
    const [authored] = ActiveAttributeIds(registries);
    assert.equal(CardsHandAttribute({ handAttribute: authored }, registries), authored);
});

test(names.boostWords, () =>
{
    const [attributeId] = ActiveAttributeIds(registries);
    const words = UpgradeEffectWords(registries, changeCard(attributeId));
    assert.ok(words.includes(AttributeShortLabel(attributeId, registries)));
});

test(names.retiredBoostWords, () =>
{
    const [migration] = attributeRules.migrations;
    const [retiredId] = migration.from;
    const words = UpgradeEffectWords(registries, changeCard(retiredId));
    assert.ok(words.includes(AttributeShortLabel(migration.to, registries)));
});

test(names.rolledBoost, () =>
{
    const boosts = rolledBoosts(plainCardId(roles.physical));
    const active = ActiveAttributeIds(registries);
    assert.ok(boosts.length > 0);
    assert.ok(boosts.every(step => active.includes(step.stat)));
});

test(names.magicCategory, () =>
{
    const magic = UpgradeCategoryOf(boost.kind, { stat: sharedHeirMigration.to }, {});
    const physicalStat = PrimaryChannelAttribute(channels.physical, registries);
    const physical = UpgradeCategoryOf(boost.kind, { stat: physicalStat }, {});
    assert.equal(magic, categories.magic);
    assert.equal(physical, categories.physical);
});

test(names.defenseFamily, () =>
{
    const stat = sharedHeirMigration.to;
    const damage = UpgradeKindFamily(boost.kind, { stat, side: sides.damage });
    const defense = UpgradeKindFamily(boost.kind, { stat, side: sides.defense });
    assert.notEqual(damage, defense);
});

test(names.spellDisclosure, () =>
{
    const profile = resolveGameProfile(fixture.traditionProfile);
    const traditionRegistries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, profile)),
        profile,
    );
    const live = Object.fromEntries(ActiveAttributeIds().map(id => [id, fixture.attributeScore]));
    const models = attributeCardModels(traditionRegistries, live);
    for (const tradition of Object.values(spellTraditions.traditions))
    {
        const heir = AttributeHeir(tradition.attribute);
        const model = models.find(entry => entry.id === heir);
        assert.ok(model.face.mainSummary.includes(tradition.label), model.face.mainSummary);
    }
});
