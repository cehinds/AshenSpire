// A card's upgrade block edits round-trip, and the upgraded card Studio shows is the one the game
// plays: the card's own block wins, merged over the card (upgradedDefinition).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { upgradedDefinition } from '../src/model/cardUpgrade.js';
import { RefreshSubclassCard, GenerateSubclassCatalog } from '../src/model/subclassCardGenerator.js';
import { scoring } from '../src/content/generated/scoring.js';
import { isCostOptOut } from '../src/model/actionCosts.js';
import * as Profile from '../src/model/gameProfile.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import { EmitStudioEvent, StudioEventNames } from '../tools/score-studio/studio/studioEvents.js';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/naming.js');
await import('../tools/score-studio/studio/cardFaceBuild.js');
const { FaceDefinition } = await import('../tools/score-studio/studio/cardFaceBuild.js');
const { LiveCardIdFor } = await import('../tools/score-studio/studio/cardModel.js');
const { studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const { FaceCostProfile } = await import('../src/model/faceCosts.js');
const Block = await import('../tools/score-studio/studio/upgradeBlock.js');
const { ChargedCostReader } = await import('../tools/score-studio/studio/chargedCosts.js');
const Edit = await import('../tools/score-studio/studio/upgradeEdit.js');
const AutoText = await import('../tools/score-studio/studio/upgradeAutoText.js');
const {
    NewEffect,
    TARGET_OPTIONS,
} = await import('../tools/score-studio/studio/featureDefaults.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-upgrade-edit.json', import.meta.url));
const ROOT_PATH = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));
const packCards = JSON.parse(readFileSync(ROOT_PATH + Case.cardsFile, TEXT_ENCODING));
const registries = createRegistries(contentBundle);

const isSweep = card => card.effects?.some(effect =>
    effect.op === Case.damageOp && effect.target === Case.areaTarget);

function sweepCard()
{
    return structuredClone(packCards.find(card => isSweep(card) && !card.upgrade));
}

function afterJson(card)
{
    return JSON.parse(JSON.stringify(card));
}

test('upgrade edits write the block the game reads, and survive a save', () =>
{
    const card = sweepCard();
    assert.equal(card.upgrade, undefined, 'the card starts with no upgrade');
    Edit.AddUpgradeEffect(card, Case.addedOp);
    Edit.ToggleUpgradeKeyword(card, Case.addedKeyword);
    Edit.SetUpgradeCost(card, Edit.UpgradeCostPools.sp, Case.spCost);
    Edit.SetUpgradeText(card, Case.upgradedText);
    const saved = afterJson(card);
    const view = Edit.UpgradedView(saved);
    assert.equal(view.effects.length, card.effects.length + 1);
    assert.ok(view.keywords.includes(Case.addedKeyword));
    assert.equal(Edit.UpgradeCostOf(saved, Edit.UpgradeCostPools.sp), Case.spCost);
    assert.equal(view.textTemplate, Case.upgradedText);
    const game = upgradedDefinition(saved);
    assert.deepEqual(game.effects, view.effects, 'the game plays the same effects');
    assert.deepEqual(game.keywords, view.keywords, 'the game plays the same keywords');
    assert.equal(game.staminaCost, Case.spCost);
});

test('clearing every change leaves no upgrade block', () =>
{
    const card = sweepCard();
    Edit.AddUpgradeEffect(card, Case.addedOp);
    Edit.RemoveUpgradeEffect(card, card.upgrade.effects.length - 1);
    Edit.SetUpgradeCost(card, Edit.UpgradeCostPools.sp, Case.spCost);
    Edit.SetUpgradeCost(card, Edit.UpgradeCostPools.sp, null);
    delete card.upgrade.effects;
    Edit.PruneEmptyUpgrade(card);
    assert.equal(card.upgrade, undefined);
});

test('every core card: the upgraded view is the card the game resolves upgraded', () =>
{
    for (const card of packCards)
    {
        const view = Edit.UpgradedView(card);
        const game = upgradedDefinition(card);
        assert.deepEqual(view.effects, game.effects, `${card.id} effects`);
        assert.deepEqual(view.keywords, game.keywords, `${card.id} keywords`);
        assert.equal(view.textTemplate, game.textTemplate, `${card.id} text`);
        if (registries.cards.has(card.id))
        {
            const resolved = resolveCard(registries, {
                cardId: card.id,
                upgraded: true,
            });
            assert.deepEqual(resolved.effects, game.effects, `${card.id} resolved effects`);
        }
    }
});

test('a generated subclass card keeps the upgrade the designer wrote through a refresh', () =>
{
    const generated = GenerateSubclassCatalog({
        subclassIds: [Case.subclassId],
        seed: Case.subclassSeed,
    }).cards[0];
    const card = structuredClone(generated);
    Edit.AddUpgradeEffect(card, Case.addedOp);
    const written = structuredClone(card.upgrade);
    const refreshed = RefreshSubclassCard(card, {
        scoring,
        rebuildText: false,
    });
    assert.notDeepEqual(refreshed.upgrade, written, 'the refresh alone rebases the upgrade');
    assert.deepEqual(Block.KeepAuthoredUpgrade(card, refreshed).upgrade, written);
});

test('a number edit rewrites the Auto upgrade text, and a typed text is left alone', () =>
{
    const card = sweepCard();
    Edit.AddUpgradeEffect(card, Case.addedOp);
    AutoText.SyncUpgradeText(card, true);
    const index = card.upgrade.effects.length - 1;
    AutoText.SetUpgradeNumber(card, index, 'amount', Case.editedAmount);
    assert.equal(card.upgrade.effects[index].amount, Case.editedAmount);
    assert.equal(card.upgrade.textTemplate, Case.upgradedText.replace('{block}', '{block}'));
    AutoText.SetUpgradeAutoText(card, false);
    Edit.SetUpgradeText(card, Case.typedText);
    AutoText.SetUpgradeNumber(card, index, 'amount', 1);
    assert.equal(card.upgrade.textTemplate, Case.typedText);
});

test('an upgrade SP on a formula-priced card is what the game charges for the upgraded card', () =>
{
    const shipped = contentBundle.cards.find(card =>
        !isCostOptOut(card) && card.staminaCost === undefined);
    const card = structuredClone(shipped);
    Edit.SetUpgradeCost(card, Edit.UpgradeCostPools.sp, Case.upgradeSp);
    const profile = Profile.resolveGameProfile(Case.profileId);
    const content = Profile.applyGameProfileToContent({
        ...contentBundle,
        cards: contentBundle.cards.map(entry => entry.id === card.id
            ? card
            : entry),
    }, profile);
    const game = Profile.bindGameProfileRegistries(createRegistries(content), profile);
    const price = ChargedCostReader(game);
    assert.equal(price(card.id, true).stamina, Case.upgradeSp, 'the upgraded card charges its SP');
    assert.notEqual(price(card.id).stamina, Case.upgradeSp, 'the base card keeps its own price');
});

test('the Upgraded preview prices the face at the upgraded SP, not the base stamped price', () =>
{
    const shipped = packCards.find(card => card.staminaCost !== undefined && card.staminaCost !== Case.upgradeSp);
    const card = structuredClone(shipped);
    card._edited = true;
    Edit.SetUpgradeCost(card, Edit.UpgradeCostPools.sp, Case.upgradeSp);
    const liveId = LiveCardIdFor(card);
    const base = FaceCostProfile(studioRegistries, FaceDefinition(card, liveId, false));
    const upgraded = FaceCostProfile(studioRegistries, FaceDefinition(card, liveId, true));
    assert.notEqual(base.stamina, Case.upgradeSp, 'the base face keeps its own price');
    assert.equal(upgraded.stamina, Case.upgradeSp, 'the upgraded face shows the upgraded SP');
});

test('clearing a cost or the text on a card with no upgrade leaves it unmarked', () =>
{
    const definition = {
        effects: [],
    };
    Edit.SetUpgradeCost(definition, 'sp', '');
    Edit.SetUpgradeText(definition, '');
    assert.equal(definition._upgradeEdited, undefined);
    assert.equal(definition.upgrade, undefined);
});

test('clearing a cost on a card with an upgrade marks it designer-edited', () =>
{
    const definition = {
        effects: [],
        upgrade: { staminaCost: 3 },
    };
    Edit.SetUpgradeCost(definition, 'sp', '');
    assert.equal(definition._upgradeEdited, true);
    assert.equal(definition.upgrade.staminaCost, undefined);
});

test('upgrade editor can add statuses, change targets, and number repeated tokens', () =>
{
    const card = {
        id: 'custom.qa_upgrade',
        name: 'QA Card',
        effects: [{ op: 'damage', target: 'enemy', amount: 8 }],
        tags: ['camp:physical', 'targeting.self'],
    };
    Edit.AddUpgradeStatus(card, 'bleed', scoring);
    Edit.AddUpgradeEffect(card, 'damage');
    Edit.AddUpgradeEffect(card, 'block');
    Edit.SetUpgradeEffectTarget(card, 1, 'allEnemies');
    Edit.SetUpgradeEffectTarget(card, 3, 'enemy');
    assert.equal(card.upgrade.effects[1].op, 'applyStatus');
    assert.equal(card.upgrade.effects[1].status, 'bleed');
    assert.equal(card.upgrade.effects[1].target, 'allEnemies');
    assert.equal(card.upgrade.effects[2].target, 'self');
    assert.equal(card.upgrade.effects[3].target, 'enemy');
    assert.ok(TARGET_OPTIONS.includes('self'));
    assert.ok(TARGET_OPTIONS.includes('enemy'));
    assert.ok(TARGET_OPTIONS.includes('allAllies'));
    const drawEffect = NewEffect(card, 'draw');
    assert.equal('target' in drawEffect, false, 'draw omits unsupported target parameter');
    const text = TextFromEffects(Edit.UpgradedView(card));
    assert.ok(text.includes('{damage}'), 'first damage uses {damage}');
    assert.ok(text.includes('{damage.2}'), 'second damage uses {damage.2}');
});

test('projectGameCard zeroes disabled resource costs on Studio-upgraded cards', () =>
{
    const withUpgradeCost = packCards.find((card) =>
        (card.upgrade?.manaCost ?? 0) > 0 || (card.upgrade?.staminaCost ?? 0) > 0);
    assert.ok(withUpgradeCost, 'at least one core card has an authored upgrade cost');
    for (const include of [['sp'], ['mp'], []])
    {
        const profile = Profile.resolveGameProfile({
            formatVersion: 1,
            core: 'ashen.core@2.0.0',
            modules: { resources: { include } },
        });
        const projected = Profile.projectGameCard(profile, {
            cardId: withUpgradeCost.id,
            upgraded: true,
        });
        if (!include.includes('sp'))
        {
            assert.equal(projected.staminaCost, 0, `${withUpgradeCost.id}+ SP zeroed`);
        }
        if (!include.includes('mp'))
        {
            assert.equal(projected.manaCost, 0, `${withUpgradeCost.id}+ MP zeroed`);
        }
    }
});

// The Auto toggle as the editors run it: set the mode, then rewrite when the mode reads Auto.
function toggleAuto(card, on)
{
  AutoText.SetUpgradeAutoText(card, on);
  AutoText.SyncUpgradeText(card, AutoText.IsUpgradeAutoText(card));
}

function undoTo(card, upgrade)
{
  card.upgrade = structuredClone(upgrade);
  EmitStudioEvent(StudioEventNames.historyStep);
}

test('Auto on rewrites custom upgrade text, and Undo brings back the text and the custom mode', () =>
{
  const card = sweepCard();
  Edit.AddUpgradeEffect(card, Case.addedOp);
  AutoText.SetUpgradeAutoText(card, false);
  Edit.SetUpgradeText(card, Case.typedText);
  const custom = structuredClone(card.upgrade);
  toggleAuto(card, true);
  assert.notEqual(card.upgrade.textTemplate, Case.typedText, 'Auto on writes the effects text');
  assert.equal(AutoText.IsUpgradeAutoText(card), true);
  undoTo(card, custom);
  assert.equal(AutoText.IsUpgradeAutoText(card), false, 'the restored text reads as custom');
});

test('typing custom text then Undo back to the effects text reads as Auto again', () =>
{
  const card = sweepCard();
  Edit.AddUpgradeEffect(card, Case.addedOp);
  toggleAuto(card, true);
  const automatic = structuredClone(card.upgrade);
  AutoText.SetUpgradeAutoText(card, false);
  Edit.SetUpgradeText(card, Case.typedText);
  assert.equal(AutoText.IsUpgradeAutoText(card), false);
  undoTo(card, automatic);
  assert.equal(AutoText.IsUpgradeAutoText(card), true);
});
