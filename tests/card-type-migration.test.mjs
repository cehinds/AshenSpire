// Verifies searchable tag/effect catalog, tagging/effect matching, changed-vs-same preview, and bulk migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COMBAT_OPCODES } from '../src/model/schemas.js';
import {
    ApplyCardTypeMigration,
    BuildCardTaggingIndex,
    BuildMigrationTagChoices,
    CollectCardTags,
    PreviewCardTypeMigration,
} from '../tools/score-studio/studio/cardTypeMigrationModel.js';
import { ReadAuthoredSetting } from '../tools/lib/gameSettings.mjs';

function readJson(relativePath)
{
    return JSON.parse(
        readFileSync(
            fileURLToPath(new URL(relativePath, import.meta.url)),
            'utf8',
        ),
    );
}

const fixture = readJson('./fixtures/card-type-migration.json');
const balanceCardTypes = ReadAuthoredSetting('balanceCardTypes');
const cardModelConfig = readJson('../tools/score-studio/studio/cardModel.json');
const migrationConfig = readJson('../tools/score-studio/studio/cardTypeMigration.json');
const dialogTexts = readJson('../tools/score-studio/studioText/toolsDialogs.json').cardTypeMigration;

const maneuverTypes = balanceCardTypes.types.filter(row => row.maneuver && row.faceLabel);
const primaryType = maneuverTypes[0];
const alternateType = maneuverTypes.find(row =>
    row.id !== primaryType.id && row.faceLabel !== primaryType.faceLabel
);
const targetDefendType = maneuverTypes.find(row =>
    row.id !== primaryType.id
    && row.id !== alternateType.id
    && row.faceLabel !== primaryType.faceLabel
    && row.faceLabel !== alternateType.faceLabel
) || alternateType;
const plainBaseType = balanceCardTypes.types.find(row =>
    !row.maneuver
    && row.baseType === targetDefendType.baseType
    && row.faceLabel !== targetDefendType.faceLabel
) || balanceCardTypes.types.find(row => !row.maneuver && row.faceLabel !== targetDefendType.faceLabel);

const { maneuverPrefix, physicalCamp, castingManeuver } = cardModelConfig.tags;
const { prefixes, spellCampTag, cardTaggingFamily } = migrationConfig;
const alternateManeuverTag = `${maneuverPrefix}${alternateType.maneuver}`;
const primaryManeuverTag = `${maneuverPrefix}${primaryType.maneuver}`;
const targetDefendManeuverTag = `${maneuverPrefix}${targetDefendType.maneuver}`;
const effectOp = COMBAT_OPCODES[0];
const effectFilterToken = `${prefixes.effect}${effectOp}`;
const badges = {
    effect: dialogTexts.effectBadge,
    keyword: dialogTexts.keywordBadge,
};

function resolveFooterFromBalanceTypes(card)
{
    const stored = balanceCardTypes.types.find(row => row.id === card.cardType);
    if (stored?.faceLabel)
    {
        return stored.faceLabel;
    }
    const tags = card.tags || [];
    const byManeuver = balanceCardTypes.types.find(row =>
        row.maneuver && tags.includes(`${maneuverPrefix}${row.maneuver}`)
    );
    if (byManeuver?.faceLabel)
    {
        return byManeuver.faceLabel;
    }
    const byBase = balanceCardTypes.types.find(row => !row.maneuver && row.baseType === card.type);
    return byBase?.faceLabel || card.type;
}

function buildScenario()
{
    const ids = fixture.syntheticIds;
    const labels = fixture.syntheticLabels;
    const taggingOnlyTag = {
        id: ids.taggingOnlyTag,
        label: labels.taggingOnlyLabel,
        blurb: labels.taggingOnlyBlurb,
        domain: labels.domain,
    };
    const unusedRegisteredTag = {
        id: ids.unusedRegisteredTag,
        label: labels.unusedLabel,
        blurb: labels.unusedBlurb,
        domain: labels.domain,
    };
    const cards = [
        {
            id: ids.migratedPhysical,
            name: labels.migratedPhysical,
            type: alternateType.baseType,
            tags: [physicalCamp, alternateManeuverTag],
        },
        {
            id: ids.migratedSpell,
            name: labels.migratedSpell,
            type: alternateType.baseType,
            tags: [spellCampTag, alternateManeuverTag],
        },
        {
            id: ids.primaryBaseline,
            name: labels.primaryBaseline,
            type: primaryType.baseType,
            tags: [physicalCamp, primaryManeuverTag],
        },
        {
            id: `${prefixes.coreCard}${ids.changingSlug}`,
            name: labels.changing,
            type: plainBaseType.baseType,
            tags: [physicalCamp, castingManeuver],
            effects: [{ op: effectOp, amount: 5 }],
        },
        {
            id: `${prefixes.coreCard}${ids.explicitSlug}`,
            name: labels.explicit,
            type: targetDefendType.baseType,
            cardType: targetDefendType.id,
            tags: [physicalCamp, targetDefendManeuverTag],
            effects: [{ op: effectOp, amount: 6 }],
        },
        {
            id: `${prefixes.coreCard}${ids.inferredSlug}`,
            name: labels.inferred,
            type: targetDefendType.baseType,
            tags: [physicalCamp, targetDefendManeuverTag],
            effects: [{ op: effectOp, amount: 4 }],
        },
    ];
    const tagging = [
        {
            family: cardTaggingFamily,
            objectId: ids.changingSlug,
            tagId: taggingOnlyTag.id,
        },
        {
            family: cardTaggingFamily,
            objectId: ids.explicitSlug,
            tagId: taggingOnlyTag.id,
        },
    ];
    return {
        cards,
        tagging,
        taggingOnlyTag,
        unusedRegisteredTag,
        registeredTags: [taggingOnlyTag, unusedRegisteredTag],
        effectOptions: [[effectFilterToken, labels.effectLabel]],
    };
}

test('CollectCardTags returns sorted unique tags across cards and optional catalog sources', () =>
{
    const { cards, tagging, registeredTags } = buildScenario();
    const expectedDirect = [...new Set(cards.flatMap(card => card.tags || []))]
        .sort((first, second) => first.localeCompare(second));
    assert.deepEqual(CollectCardTags(cards), expectedDirect);

    const expectedAll = [
        ...new Set([
            ...expectedDirect,
            ...tagging.map(row => row.tagId),
            ...registeredTags.map(tag => tag.id),
        ]),
    ].sort((first, second) => first.localeCompare(second));
    assert.deepEqual(
        CollectCardTags(cards, {
            cardTagging: tagging,
            registeredTags,
        }),
        expectedAll,
    );
});

test('BuildMigrationTagChoices exposes registered tags, tagging rows, and effects sorted by matches first', () =>
{
    const {
        cards,
        tagging,
        taggingOnlyTag,
        unusedRegisteredTag,
        registeredTags,
        effectOptions,
    } = buildScenario();
    const choices = BuildMigrationTagChoices(cards, {
        cardTagging: BuildCardTaggingIndex(tagging),
        registeredTags,
        effectOptions,
        badges,
        formatLabelWithId: ({ label, id }) => `${label} (${id})`,
        formatCount: count => String(count),
    });
    const expectedTaggingMatches = tagging.filter(row => row.tagId === taggingOnlyTag.id).length;
    const expectedEffectMatches = cards.filter(card =>
        (card.effects || []).some(effect => effect.op === effectOp)
    ).length;

    const taggingChoice = choices.find(choice => choice.id === taggingOnlyTag.id);
    const effectChoice = choices.find(choice => choice.id === effectFilterToken);
    const unusedChoice = choices.find(choice => choice.id === unusedRegisteredTag.id);

    assert.ok(taggingChoice);
    assert.equal(taggingChoice.matchCount, expectedTaggingMatches);
    assert.ok(taggingChoice.searchText.includes(taggingOnlyTag.blurb));

    assert.ok(effectChoice);
    assert.equal(effectChoice.matchCount, expectedEffectMatches);
    assert.equal(effectChoice.badge, badges.effect);

    assert.ok(unusedChoice);
    assert.equal(unusedChoice.matchCount, 0);
    assert.ok(choices.indexOf(taggingChoice) < choices.indexOf(unusedChoice));
    assert.ok(choices.indexOf(effectChoice) < choices.indexOf(unusedChoice));
});

test('PreviewCardTypeMigration skips spells when requested and predicts new footer', () =>
{
    const { cards } = buildScenario();
    const expectedCards = cards.filter(card =>
        (card.tags || []).includes(alternateManeuverTag)
        && !(card.tags || []).includes(spellCampTag)
    );
    const rows = PreviewCardTypeMigration(cards, {
        tag: alternateManeuverTag,
        targetCardType: primaryType.id,
        skipSpells: true,
        resolveFooter: resolveFooterFromBalanceTypes,
    });
    assert.equal(rows.length, expectedCards.length);
    for (const [index, row] of rows.entries())
    {
        const card = expectedCards[index];
        assert.equal(row.id, card.id);
        assert.equal(row.beforeFooter, resolveFooterFromBalanceTypes(card));
        assert.equal(row.afterFooter, primaryType.faceLabel);
        assert.equal(row.changed, row.beforeFooter !== row.afterFooter);
        assert.equal(row.alreadySame, row.beforeFooter === row.afterFooter);
    }
});

test('PreviewCardTypeMigration classifies changed vs already-same cards and sorts changed first', () =>
{
    const { cards, tagging, taggingOnlyTag } = buildScenario();
    const taggingRows = PreviewCardTypeMigration(cards, {
        tag: taggingOnlyTag.id,
        targetCardType: targetDefendType.id,
        skipSpells: true,
        resolveFooter: resolveFooterFromBalanceTypes,
        cardTagging: tagging,
    });
    assert.equal(taggingRows.length, tagging.length);
    const firstSameIndex = taggingRows.findIndex(row => row.alreadySame);
    assert.ok(firstSameIndex > 0);
    assert.ok(taggingRows.slice(0, firstSameIndex).every(row => row.changed && !row.alreadySame));
    assert.ok(taggingRows.slice(firstSameIndex).every(row => !row.changed && row.alreadySame));

    const effectRows = PreviewCardTypeMigration(cards, {
        tag: effectFilterToken,
        targetCardType: targetDefendType.id,
        skipSpells: true,
        resolveFooter: resolveFooterFromBalanceTypes,
        cardTagging: tagging,
    });
    const expectedEffectCards = cards.filter(card =>
        (card.effects || []).some(effect => effect.op === effectOp)
        && !(card.tags || []).includes(spellCampTag)
    );
    assert.equal(effectRows.length, expectedEffectCards.length);
    const effectFirstSame = effectRows.findIndex(row => row.alreadySame);
    assert.ok(effectFirstSame > 0);
    assert.ok(effectRows.slice(0, effectFirstSame).every(row => row.changed));
    assert.ok(effectRows.slice(effectFirstSame).every(row => row.alreadySame));

    const explicitCard = cards.find(card => card.cardType === targetDefendType.id);
    const inferredCard = expectedEffectCards.find(card =>
        !card.cardType && resolveFooterFromBalanceTypes(card) === targetDefendType.faceLabel
    );
    const explicitRow = effectRows.find(row => row.id === explicitCard.id);
    const inferredRow = effectRows.find(row => row.id === inferredCard.id);
    assert.equal(explicitRow.alreadySame, true);
    assert.equal(explicitRow.needsUpdate, false);
    assert.equal(inferredRow.alreadySame, true);
    assert.equal(inferredRow.needsUpdate, true);
});

test('ApplyCardTypeMigration preserves tags across direct tag, tagging rows, and effect filters', () =>
{
    const { cards, tagging, taggingOnlyTag } = buildScenario();
    const expectedDirectTargets = cards.filter(card =>
        (card.tags || []).includes(alternateManeuverTag)
        && !(card.tags || []).includes(spellCampTag)
        && card.cardType !== primaryType.id
    );
    const skippedSpells = cards.filter(card =>
        (card.tags || []).includes(alternateManeuverTag)
        && (card.tags || []).includes(spellCampTag)
    );
    const updatedDirect = ApplyCardTypeMigration(cards, {
        tag: alternateManeuverTag,
        targetCardType: primaryType.id,
        keepTags: true,
        skipSpells: true,
    });
    assert.equal(updatedDirect, expectedDirectTargets.length);
    for (const card of expectedDirectTargets)
    {
        assert.equal(card.cardType, primaryType.id);
        assert.equal(card._edited, true);
        assert.ok(card.tags.includes(alternateManeuverTag));
        assert.equal(resolveFooterFromBalanceTypes(card), primaryType.faceLabel);
    }
    for (const spellCard of skippedSpells)
    {
        assert.equal(spellCard.cardType, undefined);
    }

    const taggingIndex = BuildCardTaggingIndex(tagging);
    const expectedTaggingUpdates = cards.filter(card =>
    {
        const shortId = card.id.startsWith(prefixes.coreCard)
            ? card.id.slice(prefixes.coreCard.length)
            : card.id;
        return taggingIndex.get(shortId)?.has(taggingOnlyTag.id)
            && card.cardType !== targetDefendType.id;
    });
    const updatedByTagging = ApplyCardTypeMigration(cards, {
        tag: taggingOnlyTag.id,
        targetCardType: targetDefendType.id,
        keepTags: true,
        skipSpells: true,
        cardTagging: tagging,
    });
    assert.equal(updatedByTagging, expectedTaggingUpdates.length);
    for (const card of expectedTaggingUpdates)
    {
        assert.equal(card.cardType, targetDefendType.id);
        assert.equal(card._edited, true);
        assert.ok(card.tags.includes(castingManeuver));
    }

    const remainingEffectUpdates = cards.filter(card =>
        (card.effects || []).some(effect => effect.op === effectOp)
        && !(card.tags || []).includes(spellCampTag)
        && card.cardType !== targetDefendType.id
    );
    const updatedByEffect = ApplyCardTypeMigration(cards, {
        tag: effectFilterToken,
        targetCardType: targetDefendType.id,
        keepTags: true,
        skipSpells: true,
        cardTagging: tagging,
    });
    assert.equal(updatedByEffect, remainingEffectUpdates.length);
    for (const card of remainingEffectUpdates)
    {
        assert.equal(card.cardType, targetDefendType.id);
        assert.equal(card._edited, true);
    }
});
