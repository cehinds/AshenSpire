// Generate cards: a modal of pool priorities (src/model/cardPoolPlan.js) makes cards at exact CP.
// Generated cards carry _generated, so Replace generated finds only them.
// A run is one undo step and reaches the game only through Export.
import { StaminaCostOf } from '../../../src/model/chargedCost.js';
import { contentBundle } from '../../../src/content/index.js';
import { RankName } from '../../../src/model/combatPower.js';
import { MeasurePoolShape, PlanCardPool } from '../../../src/model/cardPoolPlan.js';
import { GenerateCard } from '../../../src/model/cardGenerator.js';
import {
    NormaliseSettings,
    ReadPoolForm,
    RenderPoolForm,
    UpdatePoolSums,
} from '../cardPoolForm.js';
import { SelectionOptions } from '../workingContext.js';
import { state } from './studioState.js';
import { Clone, EscapeHtml, studioCardOverrides, studioRegistries } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { LIVE_ID_PREFIX, NormalizeStudioCard, REF_CLASSES, ScoreCardEntry } from './cardModel.js';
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

function generationContext()
{
    return {
        scoring: state.scoring,
        spellExposureBuildup: contentBundle.balance.exposure.elementUpgradeBuildup,
        gameProfile: studioRegistries?.gameProfile ?? null,
    };
}

function generatorDefaults()
{
    const shape = state.coreShape || MeasurePoolShape(BuildCardList(), {
        scoring: state.repoScoring,
    });
    return {
        mode: PoolMode.replaceGenerated,
        ...Clone(shape),
    };
}

function renderGeneratorForm(settings)
{
    const body = generatorForm();
    body.innerHTML = RenderPoolForm(settings, {
        maxRank: generatorMaxRank(),
        statuses: Object.keys(state.scoring.statuses || {}),
        classes: GENERATOR_CLASSES,
    });
    const boardHost = document.createElement(boardConfig.tags.div);
    boardHost.id = boardConfig.hostId;
    body.appendChild(boardHost);
    tagStanceBoard.mount(boardHost, {
        enabled: settings.useTagTypeDefaults,
        rules: settings.tagTypeDefaults,
    });
    UpdatePoolSums(body, generatorMaxRank());
    ById(ElementId.preview).hidden = true;
}

function openGenerateDialog()
{
    renderGeneratorForm({
        ...generatorDefaults(),
        ...(state.generatorSettings || {}),
    });
    ById(ElementId.modal).showModal();
}

// With normalise, each percent group is scaled to 100 and written back, so the owner sees what ran.
function readGeneratorSettings({ normalise = false } = {})
{
    const read = {
        ...ReadPoolForm(generatorForm(), generatorMaxRank()),
        ...tagStanceBoard.getState(),
    };
    if (!normalise)
    {
        return read;
    }
    const settings = {
        ...NormaliseSettings(read, generatorMaxRank()),
        ...tagStanceBoard.getState(),
    };
    renderGeneratorForm(settings);
    return settings;
}

function planGeneratedPool(settings)
{
    const { mode, ...options } = settings;
    return PlanCardPool(options, generationContext());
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

function countsLine(counts, label)
{
    return Object.entries(counts)
        .sort((first, second) => second[1] - first[1])
        .map(([key, count]) =>
            poolText.countEntry({
                key: label(key),
                count,
            })
        )
        .join(poolText.countSeparator());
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
)
{
    return previewRowHtml(labelText, countsLine(counts, keyLabel));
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
        `<h4>${poolText.sampleNames()}</h4>`,
        sampleNamesHtml(plan),
    ].join('');
}

function previewGeneratedPool()
{
    const settings = NormaliseSettings(readGeneratorSettings(), generatorMaxRank());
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

// Riders can still score too high at the smallest primary.
// Then the one-effect card of the same target is fitted too and the closer of the two kept.
function fitGeneratedCard(
    def,
    input,
    target,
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
    };
    const plain = generatedCard(GenerateCard(plainInput, generationContext()), def.id);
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

function fitPlannedCards(plan, keptIds)
{
    return plan.cards.map((card, index) =>
    {
        const id = uniqueCardId(card.id, keptIds);
        return fitGeneratedCard(
            generatedCard(card, id),
            plan.inputs[index],
            plan.targets[index],
        );
    });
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
    state.generatorSettings = Clone(settings);
    const kept = keptCardsFor(settings.mode);
    const keptIds = new Set(kept.map(card => card.id));
    dropRemovedCards(keptIds);
    const fitted = fitPlannedCards(plan, keptIds);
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
    const actions = {
        open: openGenerateDialog,
        updateSums: () => UpdatePoolSums(body, generatorMaxRank()),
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
