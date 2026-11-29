// Generate cards: a modal of pool priorities (src/model/cardPoolPlan.js) makes cards at exact CP.
// Generated cards carry _generated, so Replace generated finds only them.
// A run is one undo step and reaches the game only through Export.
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
import { Clone, EscapeHtml, studioCardOverrides } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { LIVE_ID_PREFIX, NormalizeStudioCard, REF_CLASSES, ScoreCardEntry } from './cardModel.js';
import { BuildCardList } from './studioCore.js';
import { SelectStudioCard } from './cardGallery.js';
import { SyncAllViews } from './views.js';
import { StudioText } from '../studioText.js';

const GENERATOR_CLASSES = Object.freeze([
    'colorless',
    ...REF_CLASSES,
]);
const GENERATOR_SAMPLE_NAMES = 8;
const GENERATE_PAINT_DELAY_MS = 30;
// Single steps the fit may take after its jump before it settles for the nearest CP.
const FIT_STEP_LIMIT = 60;
const FIT_PROBE_STEP = 2;
const MIN_PRIMARY_AMOUNT = 1;
const SEED_RADIX = 36;
const SEED_RANGE = 1e9;
const PoolMode = Object.freeze({
    replaceGenerated: 'replaceGenerated',
    replaceAll: 'replaceAll',
    add: 'add',
});
const GENERATED_CARD_FLAGS = Object.freeze({
    _custom: true,
    _generated: true,
    _autoName: true,
});
const NO_SCHOOL_KEY = 'none';
const GENERATE_CLOSE_VALUE = 'generate';
const PoolText = Object.freeze({
    idle: 'dialogs.generateCards.generate',
    busy: 'cardsTab.poolGenerator.generating',
    cannotPlan: 'cardsTab.poolGenerator.cannotPlan',
    cannotGenerate: 'cardsTab.poolGenerator.cannotGenerate',
    generated: 'cardsTab.poolGenerator.generated',
    noSchool: 'cardsTab.poolGenerator.noSchool',
    countEntry: 'cardsTab.poolGenerator.countEntry',
    countSeparator: 'cardsTab.poolGenerator.countSeparator',
    cardCount: 'cardsTab.poolGenerator.cardCount',
    rarity: 'cardsTab.poolGenerator.rarity',
    rank: 'cardsTab.poolGenerator.rank',
    school: 'cardsTab.poolGenerator.school',
    sampleNames: 'cardsTab.poolGenerator.sampleNames',
    martialToMagicOne: 'cardsTab.poolGenerator.martialToMagicOne',
    martialToMagicMany: 'cardsTab.poolGenerator.martialToMagicMany',
    costRaisedOne: 'cardsTab.poolGenerator.costRaisedOne',
    costRaisedMany: 'cardsTab.poolGenerator.costRaisedMany',
    missesOne: 'cardsTab.poolGenerator.missesOne',
    missesMany: 'cardsTab.poolGenerator.missesMany',
});
const PreviewClass = Object.freeze({
    note: 'gen-preview-note',
    sampleNames: 'gen-sample-names',
});
const ElementId = Object.freeze({
    body: 'gen-body',
    preview: 'gen-preview',
    modal: 'generate-cards-modal',
    seed: 'gen-pool-seed',
    openButton: 'btn-generate-cards',
    defaultsButton: 'btn-gen-defaults',
    previewButton: 'btn-gen-preview',
    applyButton: 'btn-gen-apply',
});
const DICE_BUTTON_SELECTOR = '#btn-gen-dice';
const CLICK_EVENT = 'click';
const INPUT_EVENT = 'input';
const CHANGE_EVENT = 'change';

function element(id)
{
    return document.getElementById(id);
}

function generatorMaxRank()
{
    return state.scoring.rank.maxRank;
}

function generatorForm()
{
    return element(ElementId.body);
}

function generationContext()
{
    return {
        scoring: state.scoring,
        spellExposureBuildup: contentBundle.balance.exposure.elementUpgradeBuildup,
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
    UpdatePoolSums(body, generatorMaxRank());
    element(ElementId.preview).hidden = true;
}

function openGenerateDialog()
{
    renderGeneratorForm({
        ...generatorDefaults(),
        ...(state.generatorSettings || {}),
    });
    element(ElementId.modal).showModal();
}

// With normalise, each percent group is scaled to 100 and written back, so the owner sees what ran.
function readGeneratorSettings({ normalise = false } = {})
{
    const read = ReadPoolForm(generatorForm(), generatorMaxRank());
    if (!normalise)
    {
        return read;
    }
    const settings = NormaliseSettings(read, generatorMaxRank());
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
        const staminaCost = card.staminaCost ?? card.cost ?? 0;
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
            StudioText(PoolText.countEntry, {
                key: label(key),
                count,
            })
        )
        .join(StudioText(PoolText.countSeparator));
}

function schoolLabel(key)
{
    return key === NO_SCHOOL_KEY
        ? StudioText(PoolText.noSchool)
        : key;
}

function previewCountHtml(
    labelKey,
    counts,
    keyLabel,
)
{
    const label = StudioText(labelKey);
    return `<div><strong>${label}</strong> ${EscapeHtml(countsLine(counts, keyLabel))}</div>`;
}

// One preview note for `count` cards, with the one-card or many-card wording; none for zero.
function countNoteHtml(
    count,
    oneKey,
    manyKey,
)
{
    if (!count)
    {
        return '';
    }
    const key = count === 1
        ? oneKey
        : manyKey;
    return `<div class="${PreviewClass.note}">${StudioText(key, { count })}</div>`;
}

function martialToMagicNote(plan)
{
    return countNoteHtml(
        plan.martialToMagic,
        PoolText.martialToMagicOne,
        PoolText.martialToMagicMany,
    );
}

function costRaisedNote(plan)
{
    return countNoteHtml(
        costRaisedCount(plan),
        PoolText.costRaisedOne,
        PoolText.costRaisedMany,
    );
}

function missesNote(plan)
{
    return countNoteHtml(
        plan.misses,
        PoolText.missesOne,
        PoolText.missesMany,
    );
}

function sampleNamesHtml(plan)
{
    const names = plan.cards
        .slice(0, GENERATOR_SAMPLE_NAMES)
        .map(card => `<li>${EscapeHtml(card.name)}</li>`)
        .join('');
    return `<ul class="${PreviewClass.sampleNames}">${names}</ul>`;
}

function previewHtml(plan)
{
    return [
        `<h4>${StudioText(PoolText.cardCount, { count: plan.count })}</h4>`,
        previewCountHtml(
            PoolText.rarity,
            plan.counts.rarity,
            key => key,
        ),
        previewCountHtml(
            PoolText.rank,
            plan.counts.rank,
            key => RankName(Number(key)),
        ),
        previewCountHtml(
            PoolText.school,
            plan.counts.school,
            schoolLabel,
        ),
        martialToMagicNote(plan),
        costRaisedNote(plan),
        missesNote(plan),
        `<h4>${StudioText(PoolText.sampleNames)}</h4>`,
        sampleNamesHtml(plan),
    ].join('');
}

function previewGeneratedPool()
{
    const settings = NormaliseSettings(readGeneratorSettings(), generatorMaxRank());
    const preview = element(ElementId.preview);
    let plan;
    try
    {
        plan = planGeneratedPool(settings);
    }
    catch (error)
    {
        preview.hidden = false;
        preview.textContent = StudioText(PoolText.cannotPlan, { message: error.message });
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
    const probeStep = startCp < target
        ? FIT_PROBE_STEP
        : -FIT_PROBE_STEP;
    const probe = Math.max(MIN_PRIMARY_AMOUNT, startAmount + probeStep);
    if (probe === startAmount)
    {
        return {
            amount: startAmount,
            cp: startCp,
        };
    }
    const slope = (cpAt(probe) - startCp) / (probe - startAmount);
    const jumped = slope > 0
        ? Math.max(MIN_PRIMARY_AMOUNT, Math.round(startAmount + (target - startCp) / slope))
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
    const direction = Math.sign(target - cp) || -1;
    for (
        let step = 0;
        best.gap > 0 && step < FIT_STEP_LIMIT && amount + direction >= MIN_PRIMARY_AMOUNT;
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
    if (gap === 0 || input.effects === 1)
    {
        return {
            def,
            gap,
        };
    }
    const plainInput = {
        ...input,
        effects: 1,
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

// Removed Core cards leave the studio view only: their scoring overrides stay for Export.
// A removed generated card's override goes with it.
// So a new card reusing its id never takes its rank pin.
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
    for (let suffix = 2; keptIds.has(id); suffix++)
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
        Toast(StudioText(PoolText.cannotGenerate, { message: error.message }));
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
    Toast(StudioText(PoolText.generated, {
        count: fresh.length,
        exact,
    }));
    return true;
}

function rollSeed(event)
{
    if (!event.target.closest(DICE_BUTTON_SELECTOR))
    {
        return;
    }
    element(ElementId.seed).value = Math.floor(Math.random() * SEED_RANGE).toString(SEED_RADIX);
    element(ElementId.preview).hidden = true;
}

function resetGeneratorForm()
{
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
    button.textContent = StudioText(PoolText.busy);
    setTimeout(() =>
    {
        try
        {
            if (applyGeneratedPool())
            {
                element(ElementId.modal).close(GENERATE_CLOSE_VALUE);
            }
        }
        finally
        {
            button.disabled = false;
            button.textContent = StudioText(PoolText.idle);
        }
    }, GENERATE_PAINT_DELAY_MS);
}

// Wires the Generate cards dialog: open, live sums, dice, defaults, preview and Generate.
export function Wire()
{
    element(ElementId.openButton).addEventListener(CLICK_EVENT, openGenerateDialog);
    const body = generatorForm();
    const updateSums = () => UpdatePoolSums(body, generatorMaxRank());
    body.addEventListener(INPUT_EVENT, updateSums);
    body.addEventListener(CHANGE_EVENT, updateSums);
    body.addEventListener(CLICK_EVENT, rollSeed);
    element(ElementId.defaultsButton).addEventListener(CLICK_EVENT, resetGeneratorForm);
    element(ElementId.previewButton).addEventListener(CLICK_EVENT, previewGeneratedPool);
    element(ElementId.applyButton).addEventListener(CLICK_EVENT, generateAfterPaint);
}
