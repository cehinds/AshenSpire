// Staged Rebalance workspace. No live draft writes occur until Apply changes.
import { RebalanceSession, ApplyRebalanceSession } from './rebalanceSession.js';
import {
    RebalanceCardAsync,
    RebalanceItem,
    FocusedCardMetrics,
    FocusedChanges,
} from './focusedRebalance.js';
import { ScoreGeneratedItem } from '../../src/model/itemGenerator.js';
import { StudioText } from './studioText.js';
import { DomTag } from './studio/kit/dom.js';

const ElementId = Object.freeze(
    {
        dialog: 'rebalance-modal',
        form: 'rebalance-form',
        poolMode: 'rebal-pool-mode',
        scope: 'rebal-scope',
        targetRank: 'rebal-target-rank',
        targetRarity: 'rebal-target-rarity',
        targetCp: 'rebal-target-cp',
        effectCount: 'rebal-effect-count',
        staminaCost: 'rebal-sp',
        manaCost: 'rebal-mp',
        generateNames: 'rebal-generate-names',
        seed: 'rebal-seed',
        advanced: 'rebal-advanced',
        compareOriginal: 'rebal-compare-original',
        generateShortage: 'rebal-gen-shortage',
        diff: 'rebal-diff',
        otherChanges: 'rebal-other-changes',
        otherDiff: 'rebal-other-diff',
        otherSummary: 'rebal-other-summary',
        costsSection: 'rebal-costs-section',
        effectsSection: 'rebal-effects-section',
        stancesSection: 'rebal-stances-section',
        effectOptions: 'rebal-effect-options',
        stanceOptions: 'rebal-stance-options',
        cardNavigation: 'rebal-card-navigation',
        versionNavigation: 'rebal-version-navigation',
        navigation: 'rebal-navigation',
        spinner: 'rebal-spinner',
        cardPosition: 'rebal-card-position',
        variationPosition: 'rebal-variation-position',
        status: 'rebal-status',
        cardBefore: 'rebal-card-before',
        cardAfter: 'rebal-card-after',
        beforeMetrics: 'rebal-before-metrics',
        afterMetrics: 'rebal-after-metrics',
        beforeLabel: 'rebal-before-label',
        preview: 'btn-rebal-preview',
        reroll: 'btn-rebal-reroll',
        revert: 'btn-rebal-revert',
        apply: 'btn-rebal-apply',
        previousCard: 'btn-rebal-prev-card',
        nextCard: 'btn-rebal-next-card',
        previousVariation: 'btn-rebal-prev-variation',
        nextVariation: 'btn-rebal-next-variation',
        cardEditor: 'card-editor-modal',
        autoBalanceCards: 'btn-auto-balance-cards',
        autoBalanceItems: 'btn-auto-balance-items',
    },
);
const Selector = Object.freeze(
    {
        checkedEffects: '[data-rebal-effect]:checked',
        checkedStances: '[data-rebal-stance]:checked',
        preferenceInputs: '[data-rebal-effect], [data-rebal-stance]',
        editButton: '.card-editor-edit-button',
        scrollBody: '.rebalance-body',
    },
);
const Target = Object.freeze(
    {
        cards: 'cards',
        items: 'items',
    },
);
// How each target finds the tile, selection and launcher that focus returns to.
const TargetFocus = Object.freeze(
    {
        cards: Object.freeze(
            {
                selectionField: 'selectedCardId',
                tileSelector: '.studio-card-tile',
                tileDataset: 'cardId',
                launcherId: ElementId.autoBalanceCards,
            },
        ),
        items: Object.freeze(
            {
                selectionField: 'selectedItemKey',
                tileSelector: '.item-grid-tile',
                tileDataset: 'itemKey',
                launcherId: ElementId.autoBalanceItems,
            },
        ),
    },
);
const EntryKey = Object.freeze(
    {
        cards: 'id',
        items: 'key',
    },
);
const KEEP_SETTING = 'keep';
const INVALID_NUMBER = 'invalid';
const DEFAULT_SEED = '42';
const DEFAULT_RARITY = 'common';
const DEFAULT_CHANGE_VALUE = 0;
const EDITED_FLAG = '_edited';
const FIRST_POSITION = 1;
const UI_PAUSE_MS = 25;
const FRAME_BUDGET_MS = 16;
const POOL_LOCKED_SCOPES = Object.freeze(
    [
        'selected',
        'current',
    ],
);
const DEFAULT_SETTING_IDS = Object.freeze(
    [
        ElementId.targetRank,
        ElementId.targetRarity,
    ],
);
const OPTIONAL_NUMBER_IDS = Object.freeze(
    [
        ElementId.targetCp,
        ElementId.effectCount,
        ElementId.staminaCost,
        ElementId.manaCost,
    ],
);
const CARD_SECTION_IDS = Object.freeze(
    [
        ElementId.costsSection,
        ElementId.effectsSection,
        ElementId.stancesSection,
    ],
);
const SETTING_INPUT_IDS = Object.freeze(
    [
        ElementId.targetRank,
        ElementId.targetRarity,
        ElementId.targetCp,
        ElementId.effectCount,
        ElementId.staminaCost,
        ElementId.manaCost,
        ElementId.generateNames,
        ElementId.seed,
    ],
);
const PREFERENCE_GROUP_IDS = Object.freeze(
    [
        ElementId.effectOptions,
        ElementId.stanceOptions,
    ],
);
const NAVIGATION_BUTTONS = Object.freeze(
    [
        Object.freeze(
            {
                id: ElementId.previousCard,
                method: 'navigateCard',
                delta: -1,
            },
        ),
        Object.freeze(
            {
                id: ElementId.nextCard,
                method: 'navigateCard',
                delta: 1,
            },
        ),
        Object.freeze(
            {
                id: ElementId.previousVariation,
                method: 'navigateVariation',
                delta: -1,
            },
        ),
        Object.freeze(
            {
                id: ElementId.nextVariation,
                method: 'navigateVariation',
                delta: 1,
            },
        ),
    ],
);
const MECHANICAL_FIELDS = Object.freeze(
    [
        'amount',
        'stacks',
        'damage',
        'block',
        'heal',
        'break',
        'buildup',
        'manaDiscount',
        'hits',
        'repeat',
    ],
);
const CHARGE_OP = 'grantCardCharge';
const STACKS_FIELD = 'stacks';
const AMOUNT_FIELD = 'amount';
const EFFECTS_FIELD = 'effects';
const COST_FIELDS = Object.freeze(
    [
        'name',
        'rarity',
        'staminaCost',
        'manaCost',
        'cost',
    ],
);
const OtherField = Object.freeze(
    {
        upgradeMenu: 'upgradeMenu',
        tags: 'tags',
    },
);
const HIDDEN_FIELDS = Object.freeze(
    [
        'upgrade',
        'textTemplate',
        'faceTemplate',
        'kindIds',
        'cardRatingValues',
        'resourceCosts',
        'face',
    ],
);
const SUBMIT_KEY = 'Enter';
const SUBMIT_TAGS = Object.freeze(
    [
        'INPUT',
        'SELECT',
    ],
);
const NARROW_VIEWPORT_QUERY = '(max-width: 650px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const ScrollBehavior = Object.freeze(
    {
        instant: 'auto',
        smooth: 'smooth',
    },
);
const Attribute = Object.freeze(
    {
        ariaLabel: 'aria-label',
        ariaBusy: 'aria-busy',
    },
);
const DomEvent = Object.freeze(
    {
        input: 'input',
        change: 'change',
        click: 'click',
        keydown: 'keydown',
        cancel: 'cancel',
        close: 'close',
    },
);
const BUTTON_IDS = Object.freeze(
    [
        ElementId.preview,
        ElementId.reroll,
        ElementId.revert,
        ElementId.apply,
        ElementId.previousCard,
        ElementId.nextCard,
        ElementId.previousVariation,
        ElementId.nextVariation,
    ],
);
const Property = Object.freeze(
    {
        hidden: 'hidden',
        disabled: 'disabled',
        textContent: 'textContent',
        open: 'open',
        value: 'value',
        checked: 'checked',
    },
);
const EMPTY_TEXT = '';

function cloneValue(value)
{
    return structuredClone(value);
}

function pause()
{
    return new Promise(resolve => setTimeout(resolve, UI_PAUSE_MS));
}

function nextTick()
{
    return new Promise(resolve => setTimeout(resolve, 0));
}

function createBatchYield()
{
    const controller = {
        lastYield: 0,
        yieldToUi: () =>
        {
            const now = Date.now();
            if (controller.lastYield && now - controller.lastYield < FRAME_BUDGET_MS)
            {
                return Promise.resolve();
            }
            controller.lastYield = now;
            return nextTick();
        },
        reset: () =>
        {
            controller.lastYield = 0;
        },
    };
    return controller;
}

function sameValue(first, second)
{
    return JSON.stringify(first) === JSON.stringify(second);
}

function elementById(id)
{
    return document.getElementById(id);
}

function setElementProperty(
    id,
    property,
    value,
)
{
    const element = elementById(id);
    if (element)
    {
        element[property] = value;
    }
}

function stagedCard(entry)
{
    return {
        ...cloneValue(entry),
        [EDITED_FLAG]: true,
    };
}

function checkedValues(selector)
{
    return [...document.querySelectorAll(selector)].map(input => input.value);
}

// An empty field reads as null and a field the browser cannot parse as 'invalid'.
function optionalNumber(id)
{
    const element = elementById(id);
    if (element?.validity?.badInput)
    {
        return INVALID_NUMBER;
    }
    return element?.value.trim()
        ? Number(element.value)
        : null;
}

function cardSettings(cardTarget)
{
    if (!cardTarget)
    {
        return {
            effectCount: null,
            sp: null,
            mp: null,
            preferredEffects: [],
            preferredStances: [],
        };
    }
    return {
        effectCount: optionalNumber(ElementId.effectCount),
        sp: optionalNumber(ElementId.staminaCost),
        mp: optionalNumber(ElementId.manaCost),
        preferredEffects: checkedValues(Selector.checkedEffects),
        preferredStances: checkedValues(Selector.checkedStances),
    };
}

function readSettings(target)
{
    const rankValue = elementById(ElementId.targetRank)?.value;
    const targetRank = rankValue === KEEP_SETTING
        ? KEEP_SETTING
        : Number(rankValue);
    const perCard = cardSettings(target === Target.cards);
    return {
        targetRank,
        targetRarity: elementById(ElementId.targetRarity)?.value || KEEP_SETTING,
        targetCp: optionalNumber(ElementId.targetCp),
        ...perCard,
        generateNames: !!elementById(ElementId.generateNames)?.checked,
        seed: elementById(ElementId.seed)?.value.trim() || DEFAULT_SEED,
    };
}

function isPoolLockedScope()
{
    return POOL_LOCKED_SCOPES.includes(elementById(ElementId.scope)?.value);
}

function isPoolMode()
{
    return !!elementById(ElementId.poolMode)?.checked && !isPoolLockedScope();
}

function formatMetrics(row)
{
    if (!row)
    {
        return EMPTY_TEXT;
    }
    const unknown = StudioText('rebalance.workspace.unknownValue');
    return StudioText(
        'rebalance.workspace.metrics',
        {
            cp: row.cp ?? unknown,
            rank: row.rank ?? unknown,
            rarity: row.rarity || DEFAULT_RARITY,
        },
    );
}

function changeText(
    label,
    before,
    after,
)
{
    return StudioText(
        'rebalance.diff.change',
        {
            label,
            before,
            after,
        },
    );
}

function effectLabels()
{
    return {
        damage: StudioText('rebalance.diff.effects.damage'),
        block: StudioText('rebalance.diff.effects.block'),
        heal: StudioText('rebalance.diff.effects.heal'),
        poiseDamage: StudioText('rebalance.diff.effects.poiseDamage'),
        draw: StudioText('rebalance.diff.effects.draw'),
        restoreMana: StudioText('rebalance.diff.effects.restoreMana'),
        restoreStamina: StudioText('rebalance.diff.effects.restoreStamina'),
    };
}

function fieldLabels()
{
    return {
        damageSchool: StudioText('rebalance.diff.fields.damageSchool'),
        abilityKind: StudioText('rebalance.diff.fields.abilityKind'),
        keywords: StudioText('rebalance.diff.fields.keywords'),
    };
}

function costLabels()
{
    return {
        staminaCost: StudioText('dialogs.rebalance.spCost'),
        manaCost: StudioText('dialogs.rebalance.mpCost'),
        cost: StudioText('rebalance.diff.cost'),
    };
}

function effectFieldLabel(
    effect,
    field,
    labels,
)
{
    const effectLabel = labels[effect.op] || effect.op;
    if (effect.op === CHARGE_OP)
    {
        return StudioText('rebalance.diff.chargeField', { field });
    }
    if (field === STACKS_FIELD)
    {
        return StudioText('rebalance.diff.statusStacks', { status: effect.status });
    }
    if (field === AMOUNT_FIELD)
    {
        return effectLabel;
    }
    return StudioText(
        'rebalance.diff.effectField',
        {
            label: effectLabel,
            field,
        },
    );
}

function fieldChangeText(
    effect,
    label,
    before,
    after,
)
{
    if (!effect.if)
    {
        return changeText(
            label,
            before,
            after,
        );
    }
    return StudioText(
        'rebalance.diff.conditionalChange',
        {
            label,
            before,
            after,
        },
    );
}

// The status line: busy progress, a message, pool mode, an error, then the preview state.
function statusText({
    view,
    target,
    pool,
    session,
    statusMessage,
})
{
    if (view?.busy)
    {
        return StudioText(
            'rebalance.workspace.preparing',
            {
                target,
                completed: view.progress.completed,
                total: view.progress.total,
            },
        );
    }
    if (statusMessage)
    {
        return statusMessage;
    }
    if (pool)
    {
        return StudioText('rebalance.workspace.poolHelp');
    }
    return view?.error || previewStatusText(view, session);
}

function previewStatusText(view, session)
{
    if (view?.stale)
    {
        return StudioText('rebalance.workspace.stale');
    }
    if (session?.invalidCandidates.length)
    {
        if (session.canApplyValid)
        {
            return StudioText(
                'rebalance.workspace.partialStaged',
                {
                    count: session.validChangedEntries().length,
                    skipped: session.invalidCandidates.length,
                },
            );
        }
        return StudioText(
            'rebalance.workspace.invalid',
            { count: session.invalidCandidates.length },
        );
    }
    if (session?.canApply)
    {
        return StudioText(
            'rebalance.workspace.staged',
            { count: session.changedEntries().length },
        );
    }
    return view
        ? StudioText('rebalance.workspace.ready')
        : StudioText('rebalance.workspace.noEntries');
}

function cardPositionText(view, target)
{
    if (!view)
    {
        return StudioText('rebalance.workspace.emptyScope');
    }
    const tokens = {
        index: view.index + FIRST_POSITION,
        total: view.total,
    };
    return target === Target.cards
        ? StudioText('rebalance.workspace.cardPosition', tokens)
        : StudioText('rebalance.workspace.itemPosition', tokens);
}

function variationPositionText(view)
{
    if (!view)
    {
        return EMPTY_TEXT;
    }
    if (!view.variationIndex)
    {
        return StudioText(
            'rebalance.workspace.originalPosition',
            { total: view.variationTotal },
        );
    }
    return StudioText(
        'rebalance.workspace.variationPosition',
        {
            index: view.variationIndex,
            total: view.variationTotal,
        },
    );
}

function displayValue(value, none)
{
    if (value === undefined)
    {
        return none;
    }
    return typeof value === 'object'
        ? JSON.stringify(value)
        : value;
}

function wholeEffectText(effect, none)
{
    return effect
        ? JSON.stringify(effect)
        : none;
}

// The Changes lines for one effect slot: a replaced effect, or each changed number.
function effectSlotLines(
    first,
    next,
    labels,
    none,
)
{
    const effect = next || first;
    if (first?.op !== next?.op)
    {
        const label = labels[effect.op] || effect.op;
        return [changeText(
            label,
            wholeEffectText(first, none),
            wholeEffectText(next, none),
        )];
    }
    return MECHANICAL_FIELDS
        .filter(field => !sameValue(first[field], next[field]))
        .map(field =>
            fieldChangeText(
                effect,
                effectFieldLabel(
                    effect,
                    field,
                    labels,
                ),
                displayValue(first[field], none),
                displayValue(next[field], none),
            )
        );
}

function arrowButtonLabels(itemTarget)
{
    return [
        {
            id: ElementId.previousCard,
            arrow: StudioText('dialogs.rebalance.previous'),
            label: itemTarget
                ? StudioText('dialogs.rebalance.previousItem')
                : StudioText('dialogs.rebalance.previousCard'),
        },
        {
            id: ElementId.nextCard,
            arrow: StudioText('dialogs.rebalance.next'),
            label: itemTarget
                ? StudioText('dialogs.rebalance.nextItem')
                : StudioText('dialogs.rebalance.nextCard'),
        },
    ];
}

function labelButton(element, label)
{
    element.setAttribute(Attribute.ariaLabel, label);
    element.title = label;
}

function renderPoolToggle()
{
    const toggle = elementById(ElementId.poolMode);
    if (!toggle)
    {
        return;
    }
    toggle.disabled = isPoolLockedScope();
    if (toggle.disabled)
    {
        toggle.checked = false;
    }
}

function renderTargetLabels(itemTarget)
{
    for (const id of CARD_SECTION_IDS)
    {
        setElementProperty(
            id,
            Property.hidden,
            itemTarget,
        );
    }
    const revert = elementById(ElementId.revert);
    if (revert)
    {
        const label = itemTarget
            ? StudioText('dialogs.rebalance.revertItemTip')
            : StudioText('dialogs.rebalance.revertTip');
        labelButton(revert, label);
    }
    for (
        const {
            id,
            arrow,
            label,
        } of arrowButtonLabels(itemTarget)
    )
    {
        const button = elementById(id);
        if (button)
        {
            button.textContent = arrow;
            labelButton(button, label);
        }
    }
}

function renderNavigation(view, itemTarget)
{
    const hasCards = !!view && view.total > 1;
    const hasHistory = !!view && view.variationTotal > 0;
    const cardNavigation = elementById(ElementId.cardNavigation);
    if (cardNavigation)
    {
        cardNavigation.hidden = !hasCards;
        const label = itemTarget
            ? StudioText('dialogs.rebalance.items')
            : StudioText('dialogs.rebalance.cards');
        cardNavigation.setAttribute(Attribute.ariaLabel, label);
    }
    setElementProperty(
        ElementId.versionNavigation,
        Property.hidden,
        !hasHistory,
    );
    setElementProperty(
        ElementId.navigation,
        Property.hidden,
        !hasCards && !hasHistory,
    );
}

function applyBlocked(
    pool,
    session,
    scopedEntries,
)
{
    if (!pool)
    {
        return !session?.canApplyValid;
    }
    const noEntries = !scopedEntries().length;
    return noEntries && !elementById(ElementId.generateShortage)?.checked;
}

// Which buttons a view that is not busy disables, by element id.
function disabledButtons(
    view,
    pool,
    session,
    scopedEntries,
)
{
    const noView = !view;
    const atOriginal = noView || view.variationIndex === 0;
    return {
        [ElementId.preview]: noView && !pool,
        [ElementId.reroll]: noView || pool,
        [ElementId.revert]: noView || pool || atOriginal,
        [ElementId.apply]: applyBlocked(
            pool,
            session,
            scopedEntries,
        ),
        [ElementId.previousCard]: noView || view.index === 0,
        [ElementId.nextCard]: noView || view.index + 1 === view.total,
        [ElementId.previousVariation]: atOriginal,
        [ElementId.nextVariation]: noView || view.variationIndex === view.variationTotal,
    };
}

function renderButtons(
    view,
    busy,
    pool,
    workspace,
)
{
    const disabled = busy
        ? null
        : disabledButtons(
            view,
            pool,
            workspace.session,
            workspace.context.scopedEntries,
        );
    for (const id of BUTTON_IDS)
    {
        setElementProperty(
            id,
            Property.disabled,
            busy || disabled[id],
        );
    }
}

function applyButtonLabel(pool, session)
{
    if (pool)
    {
        return StudioText('dialogs.rebalance.applyPool');
    }
    if (session?.canApplyValid && session.invalidCandidates.length)
    {
        return StudioText(
            'rebalance.workspace.applyValid',
            { count: session.validChangedEntries().length },
        );
    }
    return StudioText('dialogs.rebalance.apply');
}

function renderActionLabels(pool, session)
{
    const applyText = applyButtonLabel(pool, session);
    const previewText = pool
        ? StudioText('dialogs.rebalance.previewPool')
        : StudioText('dialogs.rebalance.preview');
    setElementProperty(
        ElementId.apply,
        Property.textContent,
        applyText,
    );
    setElementProperty(
        ElementId.preview,
        Property.textContent,
        previewText,
    );
}

function renderPositions(view, target)
{
    setElementProperty(
        ElementId.cardPosition,
        Property.textContent,
        cardPositionText(view, target),
    );
    setElementProperty(
        ElementId.variationPosition,
        Property.textContent,
        variationPositionText(view),
    );
}

function clearDiff()
{
    elementById(ElementId.diff)?.replaceChildren();
    elementById(ElementId.otherDiff)?.replaceChildren();
    setElementProperty(
        ElementId.otherChanges,
        Property.hidden,
        true,
    );
}

function clearPreview()
{
    elementById(ElementId.cardBefore)?.replaceChildren();
    elementById(ElementId.cardAfter)?.replaceChildren();
    clearDiff();
}

function listItem(text)
{
    const item = document.createElement(DomTag.ListItem);
    item.textContent = text;
    return item;
}

function addDiff(text)
{
    const item = listItem(text);
    elementById(ElementId.diff)?.append(item);
}

function addOtherDiff(text)
{
    const otherDiff = elementById(ElementId.otherDiff);
    if (!otherDiff)
    {
        addDiff(text);
        return;
    }
    otherDiff.append(listItem(text));
    elementById(ElementId.otherChanges).hidden = false;
    elementById(ElementId.otherSummary).textContent = StudioText(
        'rebalance.workspace.otherChangesCount',
        { count: otherDiff.children.length },
    );
}

function addMetricDiffs(beforeMetrics, afterMetrics)
{
    const metricLabels = {
        cp: StudioText('rebalance.diff.cp'),
        rank: StudioText('rebalance.diff.rank'),
    };
    for (const [field, label] of Object.entries(metricLabels))
    {
        if (beforeMetrics[field] === afterMetrics[field])
        {
            continue;
        }
        addDiff(changeText(
            label,
            beforeMetrics[field],
            afterMetrics[field],
        ));
    }
}

function addEffectDiffs(
    change,
    beforeMetrics,
    afterMetrics,
)
{
    const actualBefore = beforeMetrics.projectedEffects || change.before;
    const actualAfter = afterMetrics.projectedEffects || change.after;
    for (const line of RebalanceMechanicalChanges(actualBefore, actualAfter))
    {
        addDiff(line);
    }
}

function otherFieldText(field)
{
    if (field === OtherField.upgradeMenu)
    {
        return StudioText('rebalance.diff.upgradeMenu');
    }
    if (field === OtherField.tags)
    {
        return StudioText('rebalance.diff.tags');
    }
    return null;
}

// One changed field: costs and effects in the Changes list, metadata under Other changes.
function addFieldDiff(
    change,
    beforeMetrics,
    afterMetrics,
)
{
    const field = change.field;
    if (COST_FIELDS.includes(field))
    {
        const label = costLabels()[field] || field;
        addDiff(changeText(
            label,
            change.before ?? DEFAULT_CHANGE_VALUE,
            change.after ?? DEFAULT_CHANGE_VALUE,
        ));
        return;
    }
    if (field === EFFECTS_FIELD)
    {
        addEffectDiffs(
            change,
            beforeMetrics,
            afterMetrics,
        );
        return;
    }
    const otherText = otherFieldText(field);
    if (otherText)
    {
        addOtherDiff(otherText);
        return;
    }
    if (HIDDEN_FIELDS.includes(field))
    {
        return;
    }
    const label = fieldLabels()[field] || field;
    addDiff(StudioText('rebalance.diff.fieldUpdated', { label }));
}

function addReportDiffs(report)
{
    const lines = [
        ...(report?.constraintErrors || []),
        ...(report?.errors || []),
        ...(report?.warnings || []),
    ];
    for (const line of lines)
    {
        addDiff(line);
    }
}

function renderMetricLines(
    before,
    candidate,
    beforeMetrics,
    afterMetrics,
)
{
    const beforeText = formatMetrics({
        ...beforeMetrics,
        rarity: before.rarity,
    });
    const afterText = formatMetrics({
        ...afterMetrics,
        rarity: candidate.rarity,
    });
    setElementProperty(
        ElementId.beforeMetrics,
        Property.textContent,
        beforeText,
    );
    setElementProperty(
        ElementId.afterMetrics,
        Property.textContent,
        afterText,
    );
}

function renderBeforeLabel(compareOriginal)
{
    const label = compareOriginal
        ? StudioText('dialogs.rebalance.original')
        : StudioText('dialogs.rebalance.previousVariation');
    setElementProperty(
        ElementId.beforeLabel,
        Property.textContent,
        label,
    );
}

// The two definitions the preview shows; cards that differ from the draft show as staged.
function previewSides(
    view,
    before,
    target,
)
{
    const cardTarget = target === Target.cards;
    const candidateOriginal = sameValue(view.candidate, view.original);
    const previousOriginal = sameValue(before, view.original);
    const candidate = cardTarget && !candidateOriginal
        ? stagedCard(view.candidate)
        : cloneValue(view.candidate);
    const original = cardTarget && !previousOriginal
        ? stagedCard(before)
        : cloneValue(before);
    return {
        candidate,
        original,
        candidateOriginal,
        previousOriginal,
    };
}

function previewKey(
    view,
    compareOriginal,
    before,
)
{
    return JSON.stringify([
        view.id,
        view.variationIndex,
        compareOriginal,
        view.candidate,
        before,
    ]);
}

function resetSettingControls()
{
    for (const id of DEFAULT_SETTING_IDS)
    {
        setElementProperty(
            id,
            Property.value,
            KEEP_SETTING,
        );
    }
    for (const id of OPTIONAL_NUMBER_IDS)
    {
        setElementProperty(
            id,
            Property.value,
            EMPTY_TEXT,
        );
    }
    for (const input of document.querySelectorAll(Selector.preferenceInputs))
    {
        input.checked = false;
    }
}

function resetControls()
{
    setElementProperty(
        ElementId.advanced,
        Property.open,
        false,
    );
    resetSettingControls();
    setElementProperty(
        ElementId.poolMode,
        Property.checked,
        false,
    );
    setElementProperty(
        ElementId.compareOriginal,
        Property.checked,
        true,
    );
    setElementProperty(
        ElementId.otherChanges,
        Property.open,
        false,
    );
}

function restoreLauncherFocus(
    launcher,
    launchedFromButton,
    dialog,
)
{
    const focusLost = document.activeElement === document.body
        || document.activeElement === dialog;
    if (launchedFromButton && focusLost)
    {
        launcher.focus({ preventScroll: true });
    }
}

// Narrow screens scroll the workspace back to the preview after a run.
function scrollPreviewToTop(dialog)
{
    const viewport = document.defaultView;
    if (!viewport?.matchMedia?.(NARROW_VIEWPORT_QUERY).matches)
    {
        return;
    }
    const body = dialog.querySelector(Selector.scrollBody);
    const behavior = viewport.matchMedia(REDUCED_MOTION_QUERY).matches
        ? ScrollBehavior.instant
        : ScrollBehavior.smooth;
    if (body?.scrollTo)
    {
        body.scrollTo({ top: 0, behavior });
    }
    else if (body)
    {
        body.scrollTop = 0;
    }
}

class RebalanceWorkspace
{
    constructor(context)
    {
        this.context = context;
        this.dialog = elementById(ElementId.dialog);
        this.session = null;
        this.opening = 0;
        this.returnFocus = null;
        this.renderedKey = EMPTY_TEXT;
        this.statusMessage = EMPTY_TEXT;
        this.batchYield = createBatchYield();
    }
    target()
    {
        return this.context.getTarget();
    }
    stagedFace(definition, original)
    {
        const face = original
            ? cloneValue(definition)
            : stagedCard(definition);
        return this.context.deriveFaceFromDef(face);
    }
    metrics(entry, original = false)
    {
        const state = this.context.state;
        if (this.target() !== Target.items)
        {
            return FocusedCardMetrics(entry, {
                scoring: state.scoring,
                faceOf: definition => this.stagedFace(definition, original),
            });
        }
        const row = ScoreGeneratedItem(
            entry,
            state.scoring,
            state.itemRules,
        );
        return {
            cp: row.cp,
            rank: row.rank,
            rarity: entry.rarity || DEFAULT_RARITY,
        };
    }
    // Authored originals keep their opening projection; detached candidates use their edits.
    tune(
        target,
        entry,
        settings,
        job,
    )
    {
        const state = this.context.state;
        if (target === Target.items)
        {
            return RebalanceItem(
                entry,
                settings,
                {
                    scoring: state.scoring,
                    rules: state.itemRules,
                },
            );
        }
        const stanceChoices = this.context.stanceChoices?.();
        const allowedStances = Array.isArray(stanceChoices)
            ? stanceChoices.map(option => option.value)
            : null;
        const stanceTags = this.context.stanceTagMap?.() ?? null;
        return RebalanceCardAsync(
            entry,
            settings,
            {
                scoring: state.scoring,
                shouldCancel: () => !job.isCurrent(),
                yieldToUi: job.yieldToUi,
                faceOf: definition => this.stagedFace(definition, definition === entry),
                allowedStances,
                stanceTags,
            },
        );
    }
    createSession(entries, target)
    {
        return new RebalanceSession({
            entries,
            target,
            settings: readSettings(target),
            yieldToUi: this.batchYield.yieldToUi,
            tune: (
                entry,
                settings,
                job,
            ) => this.tune(
                target,
                entry,
                settings,
                job,
            ),
        });
    }
    reset({ defaults = false } = {})
    {
        this.opening++;
        this.session?.close();
        this.session = null;
        this.statusMessage = EMPTY_TEXT;
        this.renderedKey = EMPTY_TEXT;
        if (defaults)
        {
            resetControls();
        }
        const entries = this.context.scopedEntries();
        const target = this.target();
        if (entries.length)
        {
            this.session = this.createSession(entries, target);
        }
        this.render();
    }
    renderStatus(
        view,
        target,
        pool,
    )
    {
        const status = statusText({
            view,
            target,
            pool,
            session: this.session,
            statusMessage: this.statusMessage,
        });
        setElementProperty(
            ElementId.status,
            Property.textContent,
            status,
        );
    }
    render()
    {
        const target = this.target();
        const view = this.session?.view();
        const busy = !!view?.busy;
        const pool = isPoolMode();
        const itemTarget = target === Target.items;
        renderPoolToggle();
        renderTargetLabels(itemTarget);
        renderNavigation(view, itemTarget);
        renderButtons(
            view,
            busy,
            pool,
            this,
        );
        setElementProperty(
            ElementId.spinner,
            Property.hidden,
            !busy,
        );
        this.dialog?.setAttribute(Attribute.ariaBusy, String(busy));
        renderActionLabels(pool, this.session);
        renderPositions(view, target);
        this.renderStatus(
            view,
            target,
            pool,
        );
        if (!view)
        {
            clearPreview();
            return;
        }
        this.renderPreview(view, target);
    }
    renderPreviewCards(
        target,
        sides,
        view,
    )
    {
        try
        {
            return this.context.renderRebalancePreview?.({
                target,
                original: sides.original,
                candidate: sides.candidate,
                beforeElement: elementById(ElementId.cardBefore),
                afterElement: elementById(ElementId.cardAfter),
                metrics: view.report?.metrics,
            });
        }
        catch (error)
        {
            this.statusMessage = StudioText(
                'rebalance.workspace.previewFailed',
                { message: error.message },
            );
            setElementProperty(
                ElementId.status,
                Property.textContent,
                this.statusMessage,
            );
            return undefined;
        }
    }
    renderPreview(view, target)
    {
        const compareOriginal = elementById(ElementId.compareOriginal)?.checked !== false;
        const before = compareOriginal
            ? view.original
            : view.previous;
        const key = previewKey(
            view,
            compareOriginal,
            before,
        );
        if (key === this.renderedKey)
        {
            return;
        }
        this.renderedKey = key;
        const sides = previewSides(
            view,
            before,
            target,
        );
        const rows = this.renderPreviewCards(
            target,
            sides,
            view,
        );
        const { beforeMetrics, afterMetrics } = this.previewMetrics(
            view,
            before,
            sides,
            rows,
        );
        renderBeforeLabel(compareOriginal);
        this.renderDiff(
            view,
            before,
            beforeMetrics,
            afterMetrics,
        );
    }
    // The preview's own metrics when it returns them, else the workspace measures both sides.
    previewMetrics(
        view,
        before,
        sides,
        rows,
    )
    {
        const beforeMetrics = rows?.before || this.metrics(before, sides.previousOriginal);
        const afterMetrics = rows?.after || this.metrics(view.candidate, sides.candidateOriginal);
        return { beforeMetrics, afterMetrics };
    }
    renderDiff(
        view,
        before,
        beforeMetrics,
        afterMetrics,
    )
    {
        renderMetricLines(
            before,
            view.candidate,
            beforeMetrics,
            afterMetrics,
        );
        clearDiff();
        addMetricDiffs(beforeMetrics, afterMetrics);
        for (const change of FocusedChanges(before, view.candidate))
        {
            addFieldDiff(
                change,
                beforeMetrics,
                afterMetrics,
            );
        }
        addReportDiffs(view.report);
        if (!elementById(ElementId.diff)?.children.length)
        {
            addDiff(StudioText('rebalance.diff.noChanges'));
        }
    }
    async runSession(active, currentOnly)
    {
        try
        {
            return await active.run({ currentOnly, onProgress: () => this.render() });
        }
        catch (error)
        {
            if (this.session === active && !active.closed)
            {
                this.statusMessage = StudioText(
                    'rebalance.workspace.runFailed',
                    { message: error.message },
                );
            }
            return undefined;
        }
    }
    async run(currentOnly = false)
    {
        if (isPoolMode())
        {
            this.context.refreshLegacy();
            this.statusMessage = StudioText('rebalance.workspace.poolUpdated');
            this.render();
            return;
        }
        if (!this.session || this.session.busy)
        {
            return;
        }
        const launcher = document.activeElement;
        const launchedFromButton = launcher === elementById(ElementId.preview)
            || launcher === elementById(ElementId.reroll);
        this.session.setSettings(readSettings(this.target()));
        this.statusMessage = EMPTY_TEXT;
        this.batchYield.reset();
        const active = this.session;
        const result = await this.runSession(active, currentOnly);
        if (this.session !== active || active.closed)
        {
            return;
        }
        this.render();
        if (!result || result.cancelled)
        {
            return;
        }
        restoreLauncherFocus(
            launcher,
            launchedFromButton,
            this.dialog,
        );
        scrollPreviewToTop(this.dialog);
    }
    // Focus returns to the edited entry's tile, its edit button, or the launcher button.
    editorReturnFocus()
    {
        const focus = this.target() === Target.items
            ? TargetFocus.items
            : TargetFocus.cards;
        const selectedId = this.context.state[focus.selectionField];
        const tiles = [...document.querySelectorAll(focus.tileSelector)];
        const tile = tiles.find(node => node.dataset[focus.tileDataset] === selectedId);
        return tile?.querySelector(Selector.editButton) || tile || elementById(focus.launcherId);
    }
    async open()
    {
        const editor = elementById(ElementId.cardEditor);
        this.returnFocus = document.activeElement;
        if (editor?.open && editor.contains(this.returnFocus))
        {
            this.returnFocus = this.editorReturnFocus();
        }
        this.reset({ defaults: true });
        const token = this.opening;
        if (editor?.open)
        {
            editor.close();
        }
        await pause();
        if (token !== this.opening)
        {
            return;
        }
        if (!this.dialog.open)
        {
            this.dialog.showModal();
        }
        this.renderedKey = EMPTY_TEXT;
        this.render();
    }
    normalizeEntry(entry)
    {
        if (this.target() === Target.items)
        {
            return entry;
        }
        const card = this.context.normalizeStudioCard(entry);
        this.context.prepareSubclassEdit?.(card);
        return card;
    }
    prepareCommitted(ids)
    {
        const committedIds = new Set(ids);
        const target = this.target();
        const key = target === Target.items
            ? EntryKey.items
            : EntryKey.cards;
        for (const entry of this.context.state[target])
        {
            if (committedIds.has(entry[key]))
            {
                this.context.prepareRebalanceCommit?.(entry, target);
            }
        }
    }
    commit()
    {
        const context = this.context;
        const skipped = this.session?.canApplyValid
            ? this.session.revertInvalid()
            : 0;
        const result = ApplyRebalanceSession(
            this.session,
            context.state,
            {
                pushHistory: context.pushHistory,
                normalize: entry => this.normalizeEntry(entry),
            },
        );
        this.prepareCommitted(result.ids);
        context.studioCardOverrides?.clear();
        context.syncAllViews();
        context.saveDraft({ autoName: false });
        this.dialog.close();
        const tokens = {
            count: result.count,
            target: this.target(),
            skipped,
        };
        const toastKey = skipped
            ? 'rebalance.workspace.appliedPartial'
            : 'rebalance.workspace.applied';
        context.toast(StudioText(toastKey, tokens));
    }
    apply()
    {
        if (isPoolMode())
        {
            this.session?.close();
            this.context.applyPool();
            return;
        }
        try
        {
            this.commit();
        }
        catch (error)
        {
            this.statusMessage = error.message;
            this.render();
        }
    }
    changed()
    {
        this.statusMessage = EMPTY_TEXT;
        this.session?.setSettings(readSettings(this.target()));
        this.render();
    }
    clearMessageAndRender(action)
    {
        action();
        this.statusMessage = EMPTY_TEXT;
        this.render();
    }
    wireSettings()
    {
        const changed = () => this.changed();
        for (const id of SETTING_INPUT_IDS)
        {
            elementById(id)?.addEventListener(DomEvent.input, changed);
            elementById(id)?.addEventListener(DomEvent.change, changed);
        }
        for (const id of PREFERENCE_GROUP_IDS)
        {
            elementById(id)?.addEventListener(DomEvent.change, changed);
        }
        elementById(ElementId.scope)?.addEventListener(DomEvent.change, () => this.reset());
        elementById(ElementId.poolMode)?.addEventListener(DomEvent.change, () =>
        {
            this.clearMessageAndRender(() => this.session?.cancel());
        });
        elementById(ElementId.compareOriginal)?.addEventListener(
            DomEvent.change,
            () => this.render(),
        );
    }
    wireButtons()
    {
        elementById(ElementId.preview)?.addEventListener(DomEvent.click, () => this.run(false));
        elementById(ElementId.reroll)?.addEventListener(DomEvent.click, () => this.run(true));
        elementById(ElementId.revert)?.addEventListener(DomEvent.click, () =>
        {
            this.clearMessageAndRender(() => this.session?.revertCurrent());
        });
        for (
            const {
                id,
                method,
                delta,
            } of NAVIGATION_BUTTONS
        )
        {
            elementById(id)?.addEventListener(DomEvent.click, () =>
            {
                this.clearMessageAndRender(() => this.session?.[method](delta));
            });
        }
    }
    submitOnEnter(event)
    {
        if (event.key !== SUBMIT_KEY || !SUBMIT_TAGS.includes(event.target.tagName))
        {
            return;
        }
        event.preventDefault();
        if (!this.session?.busy)
        {
            this.run(false);
        }
    }
    closed()
    {
        this.opening++;
        this.session?.close();
        this.session = null;
        this.renderedKey = EMPTY_TEXT;
        if (this.returnFocus?.isConnected)
        {
            this.returnFocus.focus();
        }
        this.returnFocus = null;
    }
    wireDialog()
    {
        elementById(ElementId.form)?.addEventListener(
            DomEvent.keydown,
            event => this.submitOnEnter(event),
        );
        this.dialog?.addEventListener(DomEvent.cancel, () =>
        {
            this.opening++;
            this.session?.close();
        });
        this.dialog?.addEventListener(DomEvent.close, () => this.closed());
    }
}

export function RebalanceMechanicalChanges(before = [], after = [])
{
    const labels = effectLabels();
    const none = StudioText('rebalance.diff.none');
    const slotCount = Math.max(before.length, after.length);
    const lines = [];
    for (let index = 0; index < slotCount; index++)
    {
        const first = before[index];
        const next = after[index];
        if (sameValue(first, next))
        {
            continue;
        }
        lines.push(...effectSlotLines(
            first,
            next,
            labels,
            none,
        ));
    }
    return lines;
}

export function InitFocusedRebalanceUi(context)
{
    const workspace = new RebalanceWorkspace(context);
    workspace.wireSettings();
    workspace.wireButtons();
    workspace.wireDialog();
    return {
        open: () => workspace.open(),
        reset: options => workspace.reset(options),
        render: () => workspace.render(),
        apply: () => workspace.apply(),
        run: currentOnly => workspace.run(currentOnly),
        getSession: () => workspace.session,
    };
}
