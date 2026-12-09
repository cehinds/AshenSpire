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
