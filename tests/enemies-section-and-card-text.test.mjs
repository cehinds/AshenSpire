// Abstract unit tests for the Game Rules Enemies editor model, active catalog builder, and
// custom Card Text face rendering. Every attribute, tag, mechanic, tier, act, reward pool,
// and card is read dynamically from activeCatalog.json and live game JSON.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import './helpers/studioLocationGlobal.mjs';
import { ResolveCharacterPortrait } from '../tools/score-studio/studio/workspace/character/characterSprites.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { renderCard } from '../src/ui/components/card.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    ActiveAttributeIdsFromCatalog,
    ActiveCatalog,
    ActiveMechanicsFromCatalog,
    ActiveTagsFromCatalog,
    IsCatalogMechanicActive,
    IsCatalogTagActive,
} from '../src/model/activeCatalog.js';
import {
    BuildActiveCatalog,
    FormatActiveCatalog,
} from '../tools/active-catalog.mjs';
import { withKitDom } from './helpers/dom.mjs';
import { EDITOR_CONFIG } from './helpers/content-editor-config.mjs';
import {
    ApplyTemplates,
    EntryTemplates,
} from '../tools/score-studio/contentEditor/entryTemplates.js';
import { EnemiesSection } from '../tools/score-studio/contentEditor/enemiesSection.js';
import { WithRecordedMarkup } from './helpers/studioStorage.mjs';
import {
    AddEnemyEncounter,
    ComputeEnemySheetCR,
    EnemyArtCandidates,
    EnemyAttributeList,
    EnemyTierId,
    EnsureEnemyDrops,
    FindEnemyEncounters,
    GroupedDeck,
    MoveEncounterToAct,
    RemoveEnemyFromEncounter,
    SetDeckCardCopies,
    SetEnemyCrOverride,
    SetEnemyTier,
    SetHpOverride,
    SyncReserveAndPhases,
} from '../tools/score-studio/contentEditor/enemiesModel.js';
import ACTIVE_CFG from '../tools/active-catalog.json' with { type: 'json' };
const BALANCE_REWARDS = ReadAuthoredSetting(FIX.rewardsSetting);
import ENEMIES_CONFIG from '../tools/score-studio/contentEditor/enemiesSection.json' with { type: 'json' };
import FIX from './fixtures/enemies-section-and-card-text.json' with { type: 'json' };
import { ParseKeyedPath, ReadAuthoredSetting } from '../tools/lib/gameSettings.mjs';

const {
    flags: FLAGS,
    messages: MSG,
    numbers: NUMS,
    strings: STR,
    tests: TITLES,
} = FIX;

const CATALOG = ActiveCatalog();
const CARD_PREFIX = ENEMIES_CONFIG.refPrefixes.card;
const CUT_REF = `${CARD_PREFIX}${STR.syntheticCardCut}`;
const GUARD_REF = `${CARD_PREFIX}${STR.syntheticCardGuard}`;
const ULT_REF = `${CARD_PREFIX}${STR.syntheticCardUlt}`;

function makeDynamicSheet()
{
    const activeAttrs = ActiveAttributeIdsFromCatalog(CATALOG);
    const defaultTier = ENEMIES_CONFIG.tiers[NUMS.zero];
    return {
        id: STR.syntheticEnemyId,
        name: STR.syntheticEnemyName,
        tags: [ENEMIES_CONFIG.coreTags.enemy, defaultTier.tag],
        stats: {
            attributePriority: [...activeAttrs],
            levelProfile: {
                min: NUMS.sampleLevelMin,
                max: NUMS.sampleLevelMax,
            },
            poiseMax: NUMS.samplePoiseMax,
        },
        derived: { tier: defaultTier.id },
        equipment: [],
        relics: [],
        deck: [CUT_REF, CUT_REF],
        reserve: [],
        ai: {
            [CUT_REF]: {
                aiWeight: NUMS.sampleAiWeight,
                maxConsecutive: NUMS.sampleMaxConsecutive,
                costSource: STR.costSourceAuthored,
            },
        },
        behaviour: {
            firstCard: CUT_REF,
            presentation: {
                art: STR.syntheticEnemyId,
                size: ENEMIES_CONFIG.defaults.size,
                artFaces: ENEMIES_CONFIG.defaults.facing,
            },
        },
    };
}

function makeFakeStore(initialFiles)
{
    const files = new Map(Object.entries(initialFiles));
    const dirty = new Set();
    return {
        dirty,
        Root: (path) => files.get(path),
        MarkChanged: (path) => dirty.add(path),
    };
}

function findActiveCardForTextTest(reg)
{
    const candidates = CATALOG.cards.player
        .map((id) => (reg.cards.has(id) ? reg.cards.get(id) : null))
        .filter(Boolean);
    const damageCard = candidates.find((card) =>
        (card.effects || []).some((effect) => effect?.op === STR.damageOp));
    return {
        card: damageCard || candidates[NUMS.zero] || null,
        hasDamage: Boolean(damageCard),
    };
}

test(TITLES.activeCatalogSync, () =>
{
    const fresh = BuildActiveCatalog();
    assert.equal(FormatActiveCatalog(fresh), FormatActiveCatalog(CATALOG));
    const attrIds = ActiveAttributeIdsFromCatalog(CATALOG);
    assert.ok(attrIds.length > NUMS.zero, MSG.expectedActiveAttributes);
    assert.deepEqual(
        EnemyAttributeList(ENEMIES_CONFIG).map((item) => item.id),
        attrIds,
    );
    const activeTags = ActiveTagsFromCatalog(CATALOG);
    const activeMechanics = ActiveMechanicsFromCatalog(CATALOG);
    assert.ok(activeTags.length > NUMS.zero, MSG.expectedActiveTags);
    assert.ok(activeMechanics.length > NUMS.zero, MSG.expectedActiveMechanics);
    assert.equal(IsCatalogTagActive(activeTags[NUMS.zero], CATALOG), FLAGS.yes);
    assert.equal(IsCatalogMechanicActive(activeMechanics[NUMS.zero], CATALOG), FLAGS.yes);
});

test(TITLES.activeCatalogDynamic, () =>
{
    const sandbox = mkdtempSync(join(tmpdir(), STR.tempDirPrefix));
    try
    {
        const attrPath = join(sandbox, ACTIVE_CFG.sources.attributes);
        const customTagsSource = ParseKeyedPath(ACTIVE_CFG.sources.customTags);
        const customTagsPath = join(sandbox, customTagsSource.file);
        const nodesPath = join(sandbox, ACTIVE_CFG.sources.nodesCsv);
        const featuresPath = join(sandbox, ACTIVE_CFG.sources.featuresDir);
        cpSync(ACTIVE_CFG.sources.attributes, attrPath);
        cpSync(customTagsSource.file, customTagsPath);
        cpSync(ACTIVE_CFG.sources.nodesCsv, nodesPath);
        cpSync(ACTIVE_CFG.sources.featuresDir, featuresPath, { recursive: FLAGS.yes });

        const attrs = JSON.parse(readFileSync(attrPath, STR.utf8));
        const removedAttr = attrs.pop();
        writeFileSync(attrPath, JSON.stringify(attrs, null, STR.jsonIndent), STR.utf8);

        const tagToDisable = ActiveTagsFromCatalog(CATALOG)[NUMS.zero];
        const moduleDoc = JSON.parse(readFileSync(customTagsPath, STR.utf8));
        moduleDoc[customTagsSource.key][ACTIVE_CFG.keys.disabledTags] = [tagToDisable];
        writeFileSync(customTagsPath, JSON.stringify(moduleDoc, null, STR.jsonIndent), STR.utf8);

        const updated = BuildActiveCatalog(sandbox);
        const updatedAttrs = ActiveAttributeIdsFromCatalog(updated);
        assert.ok(!updatedAttrs.includes(removedAttr.id));
        assert.equal(IsCatalogTagActive(tagToDisable, updated), FLAGS.no);
        assert.ok(updated.tags.disabled.includes(tagToDisable));
    }
    finally
    {
        rmSync(sandbox, { recursive: FLAGS.yes, force: FLAGS.yes });
    }
});

test(TITLES.tiers, () =>
{
    const sheet = makeDynamicSheet();
    const activeTag = ActiveTagsFromCatalog(CATALOG)[NUMS.zero];
    sheet.tags.push(activeTag);
    for (const tier of ENEMIES_CONFIG.tiers)
    {
        SetEnemyTier(sheet, tier.id, ENEMIES_CONFIG);
        assert.equal(EnemyTierId(sheet, ENEMIES_CONFIG), tier.id);
        assert.ok(sheet.tags.includes(ENEMIES_CONFIG.coreTags.enemy));
        assert.ok(sheet.tags.includes(tier.tag));
        assert.ok(sheet.tags.includes(activeTag));
        assert.equal(sheet.derived.tier, tier.id);
    }
});

test(TITLES.art, () =>
{
    const sheet = makeDynamicSheet();
    const expectedPrimary = FillTemplate(
        ENEMIES_CONFIG.artPatterns[NUMS.zero],
        { art: sheet.id },
    );
    const candidates = EnemyArtCandidates(sheet, ENEMIES_CONFIG);
    assert.equal(candidates[NUMS.zero], expectedPrimary);

    for (const { id } of contentBundle.enemies)
    {
        const portrait = ResolveCharacterPortrait({ id, enemy: true });
        assert.equal(EnemyArtCandidates({ id })[NUMS.zero], portrait.src, id);
    }

    sheet.behaviour.presentation.art = STR.uploadedArtPath;
    assert.deepEqual(EnemyArtCandidates(sheet, ENEMIES_CONFIG), [STR.uploadedArtPath]);
});

test(TITLES.cr, () =>
{
    const sheet = makeDynamicSheet();
    const balanceLevels = { overrides: {} };
    const cardById = new Map([
        [
            STR.syntheticCardCut,
            {
                id: STR.syntheticCardCut,
                effects: [{ op: STR.damageOp, amount: NUMS.sampleCardDamage }],
            },
        ],
    ]);
    const auto = ComputeEnemySheetCR(sheet, balanceLevels, cardById, ENEMIES_CONFIG);
    assert.ok(auto.cr > NUMS.zero);
    assert.equal(auto.manualOverride, null);

    SetEnemyCrOverride(balanceLevels, sheet.id, NUMS.overrideCr);
    const overridden = ComputeEnemySheetCR(sheet, balanceLevels, cardById, ENEMIES_CONFIG);
    assert.equal(overridden.cr, NUMS.overrideCr);
    assert.equal(overridden.manualOverride, NUMS.overrideCr);

    SetEnemyCrOverride(balanceLevels, sheet.id, null);
    assert.equal(balanceLevels.overrides[sheet.id], undefined);
});

test(TITLES.encounters, () =>
{
    const sheet = makeDynamicSheet();
    const activeTier = ENEMIES_CONFIG.tiers[NUMS.zero];
    const [firstAct, secondAct] = ENEMIES_CONFIG.acts;
    const initialFiles = Object.fromEntries(ENEMIES_CONFIG.acts.map((act) => [act.file, []]));
    const store = makeFakeStore(initialFiles);

    const created = AddEnemyEncounter(store, sheet, firstAct.act, ENEMIES_CONFIG);
    assert.equal(created.seat, firstAct.seat);
    assert.equal(created.pool, activeTier.pool);
    assert.equal(FindEnemyEncounters(store, sheet.id, ENEMIES_CONFIG).length, NUMS.one);

    if (secondAct)
    {
        const moved = MoveEncounterToAct(store, firstAct, created, secondAct.act, ENEMIES_CONFIG);
        assert.equal(moved, FLAGS.yes);
        assert.equal(store.Root(firstAct.file).length, NUMS.zero);
        assert.equal(store.Root(secondAct.file).length, NUMS.one);
        assert.equal(store.Root(secondAct.file)[NUMS.zero].seat, secondAct.seat);
        RemoveEnemyFromEncounter(store, secondAct, created, sheet.id);
    }
    else
    {
        RemoveEnemyFromEncounter(store, firstAct, created, sheet.id);
    }
    assert.equal(FindEnemyEncounters(store, sheet.id, ENEMIES_CONFIG).length, NUMS.zero);
});

test(TITLES.drops, () =>
{
    const poolIds = Object.keys(CATALOG.rewardPools);
    const activePool = poolIds[NUMS.zero];
    const balanceRewards = structuredClone(BALANCE_REWARDS);
    const drops = EnsureEnemyDrops(
        balanceRewards,
        STR.syntheticEnemyId,
        activePool,
        ENEMIES_CONFIG,
    );
    assert.equal(drops.enabled, FLAGS.yes);
    assert.deepEqual(drops.cinders, CATALOG.rewardPools[activePool].cinders);
    assert.deepEqual(drops.guaranteedDrops, []);
    assert.deepEqual(drops.bonusDrops, []);
});

test(TITLES.deckSync, () =>
{
    const sheet = makeDynamicSheet();
    SetDeckCardCopies(sheet, GUARD_REF, NUMS.two, ENEMIES_CONFIG);
    assert.equal(GroupedDeck(sheet.deck, ENEMIES_CONFIG).length, NUMS.two);
    assert.ok(sheet.ai[GUARD_REF]);

    SetDeckCardCopies(sheet, CUT_REF, NUMS.zero, ENEMIES_CONFIG);
    assert.equal(sheet.ai[CUT_REF], undefined);
    assert.equal(sheet.behaviour.firstCard, undefined);

    SyncReserveAndPhases(sheet, ULT_REF, FLAGS.yes, ENEMIES_CONFIG);
    assert.ok(sheet.reserve.includes(ULT_REF));
    assert.ok(sheet.behaviour.phases[NUMS.zero].unlockCards.includes(ULT_REF));

    SyncReserveAndPhases(sheet, ULT_REF, FLAGS.no, ENEMIES_CONFIG);
    assert.equal(sheet.reserve.length, NUMS.zero);
    assert.equal(sheet.ai[ULT_REF], undefined);

    SetHpOverride(sheet, NUMS.hpOverride);
    assert.equal(sheet.stats.hp, NUMS.hpOverride);
    SetHpOverride(sheet, STR.empty);
    assert.equal(sheet.stats.hp, undefined);
});

test(TITLES.customFace, () =>
    withKitDom((dom) => WithRecordedMarkup(dom, () =>
    {
        const reg = createRegistries(contentBundle);
        const { card, hasDamage } = findActiveCardForTextTest(reg);
        assert.ok(card, MSG.expectedActiveCard);
        const authoredTemplate = hasDamage
            ? STR.customCardTextWithDamage
            : STR.customCardTextPlain;
        const edited = {
            ...card,
            textTemplate: authoredTemplate,
            customFaceText: FLAGS.yes,
        };
        const face = renderCard(reg, { cardId: edited.id }, {
            inspection: FLAGS.no,
            level: STR.inspectLevel,
            definition: edited,
            showArt: FLAGS.no,
        });
        const html = face.innerHTML;
        assert.ok(html.includes(STR.expectedCustomPhrase), MSG.expectedCustomText);
        if (hasDamage)
        {
            assert.ok(!html.includes(STR.damageToken), MSG.expectedTokenFilled);
        }
    })));

test(TITLES.customFaceBeatsSummary, () =>
    withKitDom((dom) => WithRecordedMarkup(dom, () =>
    {
        const reg = createRegistries(contentBundle);
        const { card } = findActiveCardForTextTest(reg);
        assert.ok(card, MSG.expectedActiveCard);
        const edited = {
            ...card,
            faceTemplate: [STR.staleSummaryPhrase],
            textTemplate: STR.customCardTextPlain,
            customFaceText: FLAGS.yes,
        };
        const face = renderCard(reg, { cardId: edited.id }, {
            inspection: FLAGS.no,
            level: STR.inspectLevel,
            definition: edited,
            showArt: FLAGS.no,
        });
        const html = face.innerHTML;
        assert.ok(html.includes(STR.expectedCustomPhrase), MSG.expectedCustomText);
        assert.ok(!html.includes(STR.staleSummaryPhrase), MSG.expectedNoStaleSummary);
    })));

function templatedEnemyEntry()
{
    const templatesFile = JSON.parse(readFileSync(EDITOR_CONFIG.templates.file, STR.utf8));
    const templates = new EntryTemplates(
        templatesFile.kinds[STR.templateKind],
        templatesFile.messages,
        templatesFile.idPattern,
    );
    const raw = templates.NewEntry(STR.templatedEnemyId, STR.eliteTemplateId);
    const entry = {
        file: STR.templatedFile,
        key: STR.templatedEnemyId,
        Read: () => raw,
    };
    ApplyTemplates([entry], templates);
    return {
        entry,
        raw,
    };
}

function templatedSection(entry)
{
    const section = Object.create(EnemiesSection.prototype);
    return Object.assign(section, {
        showJson: FLAGS.no,
        enemyConfig: ENEMIES_CONFIG,
        entries: [entry],
        cardById: new Map(),
        store: { Root: () => null },
    });
}

test(TITLES.templatedEditOwnsOnlyChange, () =>
{
    const { entry, raw } = templatedEnemyEntry();
    const expected = structuredClone(raw);
    expected[STR.ownChangeKeyStats] = { [STR.ownChangeKeyHp]: NUMS.hpOverride };
    const { sheet, commit } = templatedSection(entry).DraftSheet(entry);
    SetHpOverride(sheet, NUMS.hpOverride);
    commit();
    assert.deepEqual(raw, expected, MSG.expectedOnlyOwnChange);
    commit();
    assert.deepEqual(raw, expected, MSG.expectedOnlyOwnChange);
});

test(TITLES.templatedFormReadOnly, () =>
    withKitDom(() =>
    {
        const { entry, raw } = templatedEnemyEntry();
        const before = JSON.stringify(raw);
        const section = templatedSection(entry);
        const [body] = section.FormFields(entry);
        const tierId = EnemyTierId(entry.View(), ENEMIES_CONFIG);
        const tierLabel = ENEMIES_CONFIG.tiers.find((tier) => tier.id === tierId).label;
        assert.equal(JSON.stringify(raw), before, MSG.expectedRawUntouched);
        assert.ok(body.outerHTML.includes(tierLabel), MSG.expectedTemplateRole);
    }));
