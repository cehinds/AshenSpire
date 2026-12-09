// Generate cards: a modal of pool priorities (src/model/cardPoolPlan.js) makes cards at exact CP.
// Generated cards carry _generated, so Replace generated finds only them.
// A run is one undo step and reaches the game only through Export.
import { StaminaCostOf } from '../../../src/model/chargedCost.js';
import { contentBundle } from '../../../src/content/index.js';
import { RankName } from '../../../src/model/combatPower.js';
import {
    CardMechanicalSignature,
    MeasurePoolShape,
    NormalizedCardName,
    PlanCardPool,
} from '../../../src/model/cardPoolPlan.js';
import { GenerateCard } from '../../../src/model/cardGenerator.js';
import { NamingScoring } from './naming.js';
import {
    NormaliseSettings,
    ReadPoolForm,
    RenderPoolForm,
    UpdatePoolSums,
} from '../cardPoolForm.js';
import { SelectionOptions } from '../workingContext.js';
import { state, StudioUi } from './studioState.js';
import { Clone, EscapeHtml, studioCardOverrides, studioRegistries } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import {
    LIVE_ID_PREFIX,
    NormalizeStudioCard,
    REF_CLASSES,
    ScoreCardEntry,
} from './cardModel.js';
import {
    ActiveCampChoices,
    ActiveCardTypeChoices,
    ActiveKeywordChoices,
    ActiveRangeChoices,
    ActiveRiderEffectChoices,
    ActiveSchoolChoices,
    ActiveStatusChoices,
    IsAreaTargetingActive,
} from './activeTags.js';
import { BuildCardList } from './studioCore.js';
import { SelectStudioCard } from './cardGallery.js';
import { SyncAllViews } from './views.js';
import { StudioText } from '../studioText.js';
import { ById } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { StudioSettings } from './kit/studioConfig.js';
import {
    CountText,
    Notify,
    TextGroup,
} from './kit/text.js';
import generatorTable from './poolGenerator.json' with { type: 'json' };
import boardConfig from './tagStanceBoard.json' with { type: 'json' };
import { CreateTagStanceBoard } from './tagStanceBoard.js';

const tagStanceBoard = CreateTagStanceBoard({
    getCards: () => state.cards || BuildCardList(),
});

const GENERATOR_CLASSES = Object.freeze([
    ...generatorTable.extraClasses,
    ...REF_CLASSES,
]);
const PoolMode = generatorTable.modes;
const GENERATED_CARD_FLAGS = generatorTable.generatedCardFlags;
const PreviewClass = generatorTable.previewClasses;
const ElementId = generatorTable.ids;
const poolText = TextGroup(generatorTable.textGroup);

function generatorMaxRank()
{
    return state.scoring.rank.maxRank;
}

function generatorForm()
{
    return ById(ElementId.body);
}

function poolFormContext()
{
    return {
        maxRank: generatorMaxRank(),
        classes: GENERATOR_CLASSES,
        schools: ActiveSchoolChoices(),
        camps: ActiveCampChoices(),
        types: ActiveCardTypeChoices(),
        ranges: ActiveRangeChoices(),
        effects: ActiveRiderEffectChoices(),
        statuses: ActiveStatusChoices(),
        keywords: ActiveKeywordChoices(),
        areaEnabled: IsAreaTargetingActive(),
    };
}

function scoringWithNaming(settings)
{
    const baseScoring = NamingScoring(state.scoring);
    const convention = settings?.namingConvention || generatorTable.defaultNamingConvention;
    const template = settings?.namingTemplate || generatorTable.emptyString;
    const naming = Clone(baseScoring[generatorTable.namingKey]);
    const cardNaming = naming[generatorTable.cardKey];
    cardNaming[generatorTable.conventionKey] = convention;
    if (convention === generatorTable.customNamingConvention && template)
    {
        cardNaming[generatorTable.templateKey] = template;
    }
    else
    {
        delete cardNaming[generatorTable.templateKey];
    }
    return {
        ...baseScoring,
        [generatorTable.namingKey]: naming,
    };
}

function generationContext(ctx = poolFormContext(), settings = null, existingCards = null)
{
    return {
        scoring: settings ? scoringWithNaming(settings) : state.scoring,
        spellExposureBuildup: contentBundle.balance.exposure.elementUpgradeBuildup,
        allowedSchools: ctx.schools.map(entry => entry.id),
        allowedCamps: ctx.camps.map(entry => entry.id),
        allowedTypes: ctx.types.map(entry => entry.id),
        allowedRanges: ctx.ranges.map(entry => entry.id),
        allowedKeywords: ctx.keywords.map(entry => entry.id),
        allowArea: ctx.areaEnabled,
        gameProfile: studioRegistries?.gameProfile ?? null,
        ...(Array.isArray(existingCards)
            ? { existingCards }
            : {}),
    };
}

function generatorDefaults(ctx = poolFormContext())
{
    const shape = MeasurePoolShape(BuildCardList(), {
        scoring: state.scoring || state.repoScoring,
        schools: ctx.schools.map(entry => entry.id),
        camps: ctx.camps.map(entry => entry.id),
        types: ctx.types.map(entry => entry.id),
        ranges: ctx.ranges.map(entry => entry.id),
        effects: ctx.effects.map(entry => entry.id),
        statuses: ctx.statuses.map(entry => entry.id),
        keywords: ctx.keywords.map(entry => entry.id),
    });
    const cardNaming = NamingScoring(state.scoring)?.[generatorTable.namingKey]?.[
        generatorTable.cardKey
    ];
    return {
        mode: PoolMode.replaceGenerated,
        maxSameName: generatorTable.defaultMaxSameName,
        avoidCostDuplicates: generatorTable.defaultAvoidCostDuplicates,
        namingConvention: cardNaming?.[generatorTable.conventionKey]
            || generatorTable.defaultNamingConvention,
        namingTemplate: cardNaming?.[generatorTable.templateKey] || generatorTable.emptyString,
        ...Clone(shape),
    };
}

function filterMapKeys(record, allowedIds)
{
    if (!record || typeof record !== 'object')
    {
        return {};
    }
    const allowed = new Set(allowedIds);
    return Object.fromEntries(
        Object.entries(record).filter(([key]) => allowed.has(key)),
    );
}

function pruneSettingsToContext(settings, ctx)
{
    const schoolIds = ctx.schools.map(entry => entry.id);
    const campIds = ctx.camps.map(entry => entry.id);
    const typeIds = ctx.types.map(entry => entry.id);
    const rangeIds = ctx.ranges.map(entry => entry.id);
    const effectIds = new Set(ctx.effects.map(entry => entry.id));
    const statusIds = new Set(ctx.statuses.map(entry => entry.id));
    const keywordIds = new Set(ctx.keywords.map(entry => entry.id));
    return {
        ...settings,
        perSchool: filterMapKeys(settings.perSchool, schoolIds),
        perCamp: filterMapKeys(settings.perCamp, campIds),
        type: filterMapKeys(settings.type, typeIds),
        range: filterMapKeys(settings.range, rangeIds),
        allowedEffects: (settings.allowedEffects || []).filter(id => effectIds.has(id)),
        allowedStatuses: (settings.allowedStatuses || []).filter(id => statusIds.has(id)),
        allowedKeywords: (settings.allowedKeywords || []).filter(id => keywordIds.has(id)),
        ...(ctx.areaEnabled ? {} : { areaOdds: 0 }),
    };
}

function renderGeneratorForm(settings)
{
    const body = generatorForm();
    const ctx = poolFormContext();
    const pruned = pruneSettingsToContext(settings, ctx);
    body.innerHTML = RenderPoolForm(pruned, ctx);
    const boardHost = document.createElement(boardConfig.tags.div);
    boardHost.id = boardConfig.hostId;
    body.appendChild(boardHost);
    tagStanceBoard.mount(boardHost, {
        enabled: pruned.useTagTypeDefaults,
        rules: pruned.tagTypeDefaults,
    });
    UpdatePoolSums(body, ctx.maxRank, ctx);
    ById(ElementId.preview).hidden = true;
}

function openGenerateDialog()
{
    const ctx = poolFormContext();
    renderGeneratorForm({
        ...generatorDefaults(ctx),
        ...(state.generatorSettings || {}),
    });
    ById(ElementId.modal).showModal();
}

/** Re-renders the Generate cards modal in place if it is currently open when tags change. */
export function RefreshGenerateDialogIfOpen()
{
    const modal = ById(ElementId.modal);
    const body = generatorForm();
    if (!modal?.open || !body)
    {
        return;
    }
    const ctx = poolFormContext();
    const current = {
        ...ReadPoolForm(body, ctx.maxRank, ctx),
        ...tagStanceBoard.getState(),
    };
    renderGeneratorForm({
        ...generatorDefaults(ctx),
        ...current,
    });
}

// With normalise, each percent group is scaled to 100 and written back, so the owner sees what ran.
function readGeneratorSettings({ normalise = false } = {})
{
    const ctx = poolFormContext();
    const read = {
        ...ReadPoolForm(generatorForm(), ctx.maxRank, ctx),
        ...tagStanceBoard.getState(),
    };
    if (!normalise)
    {
        return read;
    }
    const settings = {
        ...NormaliseSettings(read, ctx.maxRank, ctx),
        ...tagStanceBoard.getState(),
    };
    renderGeneratorForm(settings);
    return settings;
}

function planGeneratedPool(settings)
{
    const { mode, ...options } = settings;
    const existingCards = keptCardsFor(mode);
    return PlanCardPool(options, generationContext(poolFormContext(), settings, existingCards));
}

// Cards the generator made dearer than the plan dealt them (it raises SP, then MP, before HP).
function costRaisedCount(plan)
{
    return plan.cards.filter((card, index) =>
    {
        const input = plan.inputs[index] || {};
        const staminaCost = StaminaCostOf(card) ?? 0;
        const staminaRaised = Number.isFinite(input.sp) && staminaCost > input.sp;
        const manaRaised = Number.isFinite(input.mp) && (card.manaCost || 0) > input.mp;
        return staminaRaised || manaRaised;
    }).length;
}

function countsLine(counts, label, sortEntries = null)
{
    const entries = Object.entries(counts);
    entries.sort(sortEntries || ((first, second) => second[1] - first[1]));
    return entries
        .map(([key, count]) =>
            poolText.countEntry({
                key: label(key),
                count,
            })
        )
        .join(poolText.countSeparator());
}

function costCountsOf(cards, readCost)
{
    const counts = {};
    for (const card of cards)
    {
        const key = String(Math.max(0, Number(readCost(card)) || 0));
        counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
}

function numericKeyOrder(first, second)
{
    return Number(first[0]) - Number(second[0]);
}

function schoolLabel(key)
{
    return key === generatorTable.noSchool
        ? poolText.noSchool()
        : key;
}

function previewRowHtml(labelText, text)
{
    return `<div><strong>${labelText}</strong> ${EscapeHtml(text)}</div>`;
}

function previewCountHtml(
    labelText,
    counts,
    keyLabel,
    sortEntries = null,
)
{
    return previewRowHtml(labelText, countsLine(counts, keyLabel, sortEntries));
}

// One preview note for `count` cards, with the one-card or many-card wording; none for zero.
function countNoteHtml(
    count,
    oneEntry,
    manyEntry,
)
{
    if (!count)
    {
        return '';
    }
    const text = CountText({
        one: oneEntry,
        many: manyEntry,
    }, count);
    return `<div class="${PreviewClass.note}">${text}</div>`;
}

function martialToMagicNote(plan)
{
    return countNoteHtml(
        plan.martialToMagic,
        poolText.martialToMagicOne,
        poolText.martialToMagicMany,
    );
}

function costRaisedNote(plan)
{
    return countNoteHtml(
        costRaisedCount(plan),
        poolText.costRaisedOne,
        poolText.costRaisedMany,
    );
}

function missesNote(plan)
{
    return countNoteHtml(
        plan.misses,
        poolText.missesOne,
        poolText.missesMany,
    );
}

function skippedDuplicatesNote(plan)
{
    return countNoteHtml(
        plan.skippedDuplicates,
        poolText.skippedDuplicatesOne,
        poolText.skippedDuplicatesMany,
    );
}

function positiveSetting(value, floor)
{
    return Number.isFinite(value)
        ? Math.max(floor, value)
        : floor;
}

function sampleNamesHtml(plan)
{
    const limit = positiveSetting(StudioSettings.limits.generatorSampleNames, 0);
    const names = plan.cards
        .slice(0, limit)
        .map(card => `<li>${EscapeHtml(card.name)}</li>`)
        .join('');
    return `<ul class="${PreviewClass.sampleNames}">${names}</ul>`;
}

function readPreviewCost(card, row)
{
    return row.id === generatorTable.staminaCostRowId
        ? StaminaCostOf(card)
        : card[row.cardField];
}

function previewCostRowsHtml(plan)
{
    return generatorTable.previewCostRows.map(row =>
        previewCountHtml(
            poolText[row.labelKey](),
            costCountsOf(plan.cards, card => readPreviewCost(card, row)),
            key => poolText[row.entryKey]({ cost: key }),
            numericKeyOrder,
        )
    );
}

function tagDefaultsPreviewHtml(plan)
{
    const matches = plan.tagMatches || {};
    if (!Object.keys(matches).length)
    {
        return '';
    }
    return previewCountHtml(
        poolText.tagDefaults(),
        matches,
        key => key,
    );
}

function tagPrecedencePreviewHtml(plan)
{
    const conflicts = plan.conflictSummary || [];
    if (!conflicts.length)
    {
        return '';
    }
    const items = conflicts
        .sort((first, second) => second.count - first.count)
        .map(entry => poolText.precedenceEntry({
            winner: entry.winnerTag,
            target: entry.cardType || entry.stance,
            overridden: entry.overriddenTags.join(poolText.countSeparator()),
            count: entry.count,
        }))
        .join(poolText.countSeparator());
    return previewRowHtml(poolText.tagPrecedence(), items);
}
function previewHtml(plan)
{
    return [
        `<h4>${poolText.cardCount({ count: plan.count })}</h4>`,
        previewCountHtml(
            poolText.rarity(),
            plan.counts.rarity,
            key => key,
        ),
        previewCountHtml(
            poolText.rank(),
            plan.counts.rank,
            key => RankName(Number(key)),
        ),
        previewCountHtml(
            poolText.school(),
            plan.counts.school,
            schoolLabel,
        ),
        ...previewCostRowsHtml(plan),
        previewCountHtml(
            poolText.cardType(),
            plan.counts.type,
            key => key,
        ),
        tagDefaultsPreviewHtml(plan),
        tagPrecedencePreviewHtml(plan),
        martialToMagicNote(plan),
        costRaisedNote(plan),
        missesNote(plan),
        skippedDuplicatesNote(plan),
        `<h4>${poolText.sampleNames()}</h4>`,
        sampleNamesHtml(plan),
    ].join('');
}

function previewGeneratedPool()
{
    const ctx = poolFormContext();
    const settings = NormaliseSettings(
        readGeneratorSettings(),
        ctx.maxRank,
        ctx,
    );
    const preview = ById(ElementId.preview);
    let plan;
    try
    {
        plan = planGeneratedPool(settings);
    }
    catch (error)
    {
        preview.hidden = false;
        preview.textContent = poolText.cannotPlan({ message: error.message });
        return;
    }
    preview.innerHTML = previewHtml(plan);
    preview.hidden = false;
}

// One probe estimates CP per authored point, then a jump lands near the target.
function jumpTowardTarget(
    cpAt,
    startAmount,
    target,
)
{
    const startCp = cpAt(startAmount);
    if (startCp === target)
    {
        return {
            amount: startAmount,
            cp: startCp,
        };
    }
    const { fitProbeStep, minPrimaryAmount } = StudioSettings.generator;
    const probeMagnitude = positiveSetting(fitProbeStep, 1);
    const minAmount = positiveSetting(minPrimaryAmount, 1);
    const probeStep = startCp < target
        ? probeMagnitude
        : -probeMagnitude;
    const probe = Math.max(minAmount, startAmount + probeStep);
    if (probe === startAmount)
    {
        return {
            amount: startAmount,
            cp: startCp,
        };
    }
    const slope = (cpAt(probe) - startCp) / (probe - startAmount);
    const jumped = slope > 0
        ? Math.max(minAmount, Math.round(startAmount + (target - startCp) / slope))
        : probe;
    return {
        amount: jumped,
        cp: cpAt(jumped),
    };
}

// Whether a step in `direction` has carried the CP past the target.
function passedTarget(
    direction,
    cp,
    target,
)
{
    return direction > 0
        ? cp > target
        : cp < target;
}

// The nearer of the best fit so far and this amount.
function nearerFit(
    best,
    amount,
    gap,
)
{
    if (gap >= best.gap)
    {
        return best;
    }
    return {
        amount,
        gap,
    };
}

// Single steps from the jump finish the fit; the nearest amount seen is kept.
function stepTowardTarget(
    cpAt,
    start,
    target,
)
{
    let amount = start.amount;
    let cp = start.cp;
    let best = {
        amount,
        gap: Math.abs(cp - target),
    };
    const stepLimit = positiveSetting(StudioSettings.generator.fitStepLimit, 0);
    const minAmount = positiveSetting(StudioSettings.generator.minPrimaryAmount, 1);
    const direction = Math.sign(target - cp) || -1;
    for (
        let step = 0;
        best.gap > 0 && step < stepLimit && amount + direction >= minAmount;
        step++
    )
    {
        amount += direction;
        cp = cpAt(amount);
        best = nearerFit(
            best,
            amount,
            Math.abs(cp - target),
        );
        if (
            passedTarget(
                direction,
                cp,
                target,
            )
        )
        {
            break;
        }
    }
    return best;
}

// The studio measures cards in the class's reference fight, not the generator's own face.
// So each card's primary amount is fitted until the studio's CP equals the target.
// Returns the gap left.
function fitCardToStudioCp(def, target)
{
    const primary = def.effects?.[0];
    if (!primary || !Number.isFinite(primary.amount))
    {
        return Infinity;
    }
    const cpAt = amount =>
    {
        primary.amount = amount;
        return ScoreCardEntry(def).cp;
    };
    const start = jumpTowardTarget(
        cpAt,
        primary.amount,
        target,
    );
    const best = stepTowardTarget(
        cpAt,
        start,
        target,
    );
    primary.amount = best.amount;
    return best.gap;
}

function generatedCard(card, id)
{
    return NormalizeStudioCard({
        ...card,
        id,
        ...GENERATED_CARD_FLAGS,
    });
}

function collidesWithPool(card, tracker)
{
    const nameKey = NormalizedCardName(card?.name);
    const overNameLimit = tracker.maxSameName > 0
        && Boolean(nameKey)
        && (tracker.nameCounts.get(nameKey) || 0) >= tracker.maxSameName;
    const duplicateCost = tracker.avoidCostDuplicates
        && tracker.seenSignatures.has(CardMechanicalSignature(card));
    return overNameLimit || duplicateCost;
}

function recordInTracker(card, tracker)
{
    const nameKey = NormalizedCardName(card?.name);
    if (nameKey)
    {
        tracker.nameCounts.set(nameKey, (tracker.nameCounts.get(nameKey) || 0) + 1);
    }
    if (tracker.avoidCostDuplicates)
    {
        tracker.seenSignatures.add(CardMechanicalSignature(card));
    }
}

// Riders can still score too high at the smallest primary.
// Then the one-effect card of the same target is fitted too and the closer of the two kept,
// unless falling back to one effect would introduce a duplicate name or cost-only clone.
function fitGeneratedCard(
    def,
    input,
    target,
    settings,
    tracker,
)
{
    const gap = fitCardToStudioCp(def, target);
    const singleEffect = generatorTable.singleEffectCount;
    if (gap === 0 || input.effects === singleEffect)
    {
        return {
            def,
            gap,
        };
    }
    const plainInput = {
        ...input,
        effects: singleEffect,
        riders: undefined,
    };
    const plain = generatedCard(
        GenerateCard(plainInput, generationContext(poolFormContext(), settings)),
        def.id,
    );
    if (collidesWithPool(plain, tracker))
    {
        return {
            def,
            gap,
        };
    }
    const plainGap = fitCardToStudioCp(plain, target);
    return plainGap < gap
        ? {
            def: plain,
            gap: plainGap,
        }
        : {
            def,
            gap,
        };
}

function keptCardsFor(mode)
{
    if (mode === PoolMode.replaceAll)
    {
        return [];
    }
    return mode === PoolMode.add
        ? state.cards
        : state.cards.filter(card => !card._generated);
}

// Removed Core cards leave the studio view only, and their scoring overrides stay for Export.
// A removed generated card's override goes too, so a new card with its id gets no rank pin.
function dropRemovedCards(keptIds)
{
    const removed = state.cards.filter(card => !keptIds.has(card.id));
    for (const gone of removed)
    {
        if (gone._generated && state.scoring.overrides)
        {
            delete state.scoring.overrides[gone.id];
        }
        studioCardOverrides.delete(gone.id);
        studioCardOverrides.delete(`${LIVE_ID_PREFIX}${gone.id}`);
    }
}

// Ids stay unique when Add to the pool runs twice with one seed.
function uniqueCardId(baseId, keptIds)
{
    let id = baseId;
    for (let suffix = generatorTable.firstSuffix; keptIds.has(id); suffix++)
    {
        id = `${baseId}.${suffix}`;
    }
    keptIds.add(id);
    return id;
}

function createUniquenessTracker(kept, settings)
{
    const tracker = {
        maxSameName: Number(settings?.maxSameName) > 0
            ? Math.floor(Number(settings.maxSameName))
            : 0,
        avoidCostDuplicates: Boolean(settings?.avoidCostDuplicates),
        nameCounts: new Map(),
        seenSignatures: new Set(),
    };
    for (const card of kept)
    {
        recordInTracker(card, tracker);
    }
    return tracker;
}

function fitPlannedCards(plan, keptIds, kept, settings)
{
    const tracker = createUniquenessTracker(kept, settings);
    return plan.cards.map((card, index) =>
    {
        const id = uniqueCardId(card.id, keptIds);
        const fitted = fitGeneratedCard(
            generatedCard(card, id),
            plan.inputs[index],
            plan.targets[index],
            settings,
            tracker,
        );
        recordInTracker(fitted.def, tracker);
        return fitted;
    });
}

function applyNamingConventionToState(settings)
{
    const nextScoring = scoringWithNaming(settings);
    state.scoring[generatorTable.namingKey] = nextScoring[generatorTable.namingKey];
}

function applyGeneratedPool()
{
    const settings = readGeneratorSettings({
        normalise: true,
    });
    let plan;
    try
    {
        plan = planGeneratedPool(settings);
    }
    catch (error)
    {
        Notify(poolText.cannotGenerate, { message: error.message });
        return false;
    }
    PushHistory();
    applyNamingConventionToState(settings);
    state.generatorSettings = Clone(settings);
    const kept = keptCardsFor(settings.mode);
    const keptIds = new Set(kept.map(card => card.id));
    dropRemovedCards(keptIds);
    const fitted = fitPlannedCards(plan, keptIds, kept, settings);
    const fresh = fitted.map(fit => fit.def);
    const exact = fitted.filter(fit => fit.gap === 0).length;
    state.cards = [
        ...fresh,
        ...kept,
    ];
    if (fresh.length)
    {
        SelectStudioCard(fresh[0].id, SelectionOptions.DeferredReveal);
    }
    SyncAllViews();
    SaveDraft();
    Notify(poolText.generated, {
        count: fresh.length,
        exact,
    });
    return true;
}

function rollSeed(event)
{
    if (!event.target.closest(generatorTable.diceButtonSelector))
    {
        return;
    }
    const { range, radix } = generatorTable.seed;
    ById(ElementId.seed).value = Math.floor(Math.random() * range).toString(radix);
    ById(ElementId.preview).hidden = true;
}

function resetGeneratorForm()
{
    tagStanceBoard.closeContextMenu();
    renderGeneratorForm({
        ...generatorDefaults(),
        mode: readGeneratorSettings().mode,
    });
}

// Scoring a whole pool takes a few seconds, so the button says so and work starts after a paint.
function generateAfterPaint(event)
{
    const button = event.currentTarget;
    if (button.disabled)
    {
        return;
    }
    button.disabled = true;
    button.textContent = poolText.generating();
    setTimeout(() =>
    {
        try
        {
            if (applyGeneratedPool())
            {
                tagStanceBoard.closeContextMenu();
                ById(ElementId.modal).close(generatorTable.generateCloseValue);
            }
        }
        finally
        {
            button.disabled = false;
            button.textContent = StudioText(generatorTable.idleTextKey);
        }
    }, StudioSettings.timing.generatePaintDelayMs);
}

// Wires the Generate cards dialog from poolGenerator.json: open, live sums, dice, defaults,
// preview and Generate.
export function Wire()
{
    const body = generatorForm();
    StudioUi.refreshGenerateDialog = RefreshGenerateDialogIfOpen;
    const actions = {
        open: openGenerateDialog,
        updateSums: () =>
        {
            const ctx = poolFormContext();
            UpdatePoolSums(body, ctx.maxRank, ctx);
        },
        rollSeed,
        resetForm: resetGeneratorForm,
        preview: previewGeneratedPool,
        generate: generateAfterPaint,
    };
    BindControls(
        generatorTable.bindings,
        actions,
        { ids: ElementId },
    );
}
