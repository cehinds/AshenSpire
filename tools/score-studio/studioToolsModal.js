// tools/score-studio/studioToolsModal.js — UI controllers for the Auto-Balance and Batch
// Generator modals in Score Studio.
import {
    DEFAULT_CARD_BALANCE_PRESET,
    DEFAULT_ITEM_BALANCE_PRESET,
    ResolveQuotaCounts,
    BuildTargetSlots,
    AutoBalanceCards,
    AutoBalanceItems,
} from '../../src/model/autoBalance.js';
import {
    GenerateCardBatch,
    GENERATOR_STANCES,
} from '../../src/model/cardGenerator.js';
import { GenerateItemBatch } from '../../src/model/itemGenerator.js';
import { GEAR_TYPES } from '../../src/content/gearTypes.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from './studio/kit/dom.js';

export {
    GEAR_TYPES,
    GenerateCardBatch,
    GenerateItemBatch,
};
import {
    DEFAULT_CUSTOM_DECKS_PATH,
    buildStudioBundle,
    currentStudioBundle,
} from './customDecks.js';
import { deckCatalogOptions, resolveStudioDeck } from './deckCatalog.js';
import { InitFocusedRebalanceUi } from './focusedRebalanceUi.js';
import { removeCardsAndReferences } from './cardSelection.js';
import { SelectionOptions } from './workingContext.js';
import { StudioText } from './studioText.js';
import {
    AddItemsToLoadout,
    GetLoadout,
    ListLoadouts,
    OnLoadoutsChanged,
    RemoveItemsFromLoadout,
    RunWithoutUndoPoint,
} from './loadoutStore.js';
import {
    ActiveBatchCampChoices,
    ActiveKeywordChoices,
    ActiveRiderEffectChoices,
    ActiveSchoolChoices,
    ActiveStatusChoices,
    ActiveTargetingChoices,
    IsTagActiveInStudio,
} from './studio/activeTags.js';

const SHARED_CLASS_ID = 'colorless';
const ElementId = Object.freeze(
    {
        btnAutoBalanceCards: 'btn-auto-balance-cards',
        btnAutoBalanceItems: 'btn-auto-balance-items',
        btnBatchGenerateCards: 'btn-batch-generate-cards',
        btnBatchGenerateItems: 'btn-batch-generate-items',
        btnGenRun: 'btn-gen-run',
        btnRebalApply: 'btn-rebal-apply',
        btnRebalDefaults: 'btn-rebal-defaults',
        btnRebalExportJson: 'btn-rebal-export-json',
        btnRebalSaveRepo: 'btn-rebal-save-repo',
        inputRebalLoadJson: 'input-rebal-load-json',
        filterDeck: 'filter-deck',
        filterItemDeck: 'filter-item-deck',
        genAimMax: 'gen-aim-max',
        genCardCamp: 'gen-card-camp',
        genCardClass: 'gen-card-class',
        genCardEffects: 'gen-card-effects',
        genCardFields: 'gen-card-fields',
        genCardRarity: 'gen-card-rarity',
        genCardSchool: 'gen-card-school',
        genCardStances: 'gen-card-stances',
        genCardTargeting: 'gen-card-targeting',
        genCardType: 'gen-card-type',
        genCount: 'gen-count',
        genDeck: 'gen-deck',
        genItemArmourGroup: 'gen-item-armour-group',
        genItemElement: 'gen-item-element',
        genItemFields: 'gen-item-fields',
        genItemKind: 'gen-item-kind',
        genItemRange: 'gen-item-range',
        genItemRarity: 'gen-item-rarity',
        genItemRelicMode: 'gen-item-relic-mode',
        genItemTraits: 'gen-item-traits',
        genItemWeaponType: 'gen-item-weapon-type',
        genNaming: 'gen-naming',
        genRank: 'gen-rank',
        genSeed: 'gen-seed',
        genTargetCards: 'gen-target-cards',
        genTargetItems: 'gen-target-items',
        generateModal: 'generate-modal',
        generateModalTitle: 'generate-modal-title',
        rebalAimMax: 'rebal-aim-max',
        rebalCount: 'rebal-count',
        rebalGenShortage: 'rebal-gen-shortage',
        rebalMode: 'rebal-mode',
        rebalNaming: 'rebal-naming',
        rebalPoolMode: 'rebal-pool-mode',
        rebalPreviewSummary: 'rebal-preview-summary',
        rebalRank0: 'rebal-rank-0',
        rebalRank1: 'rebal-rank-1',
        rebalRank2: 'rebal-rank-2',
        rebalRank3: 'rebal-rank-3',
        rebalRank4: 'rebal-rank-4',
        rebalRank5: 'rebal-rank-5',
        rebalRankTotal: 'rebal-rank-total',
        rebalRankUnit: 'rebal-rank-unit',
        rebalRarBoss: 'rebal-rar-boss',
        rebalRarBossWrap: 'rebal-rar-boss-wrap',
        rebalRarCommon: 'rebal-rar-common',
        rebalRarRare: 'rebal-rar-rare',
        rebalRarUncommon: 'rebal-rar-uncommon',
        rebalRarityTotal: 'rebal-rarity-total',
        rebalRarityUnit: 'rebal-rarity-unit',
        rebalScope: 'rebal-scope',
        rebalSeed: 'rebal-seed',
        rebalTargetCards: 'rebal-target-cards',
        rebalTargetItems: 'rebal-target-items',
        rebalTrimSurplus: 'rebal-trim-surplus',
        rebalanceModal: 'rebalance-modal',
        rebalanceModalTitle: 'rebalance-modal-title',
    },
);
const RANK_INPUT_PREFIX = 'rebal-rank-';
const CHECKED_STANCES_SELECTOR = '#gen-card-stances input:checked';
const CHECKED_KEYWORDS_SELECTOR = '#gen-card-keywords input:checked';
const CHECKED_INPUT_SELECTOR = 'input:checked';
const STANCE_CHECK_CLASS = 'studio-check';
const STANCE_LABEL_SPACE = ' ';
const Target = Object.freeze(
    {
        cards: 'cards',
        items: 'items',
    },
);
const ALL_VALUE = 'all';
const MANAGE_DECKS_VALUE = '__manage__';
const AUTO_VALUE = 'auto';
const EMPTY_OPTION_VALUE = '';
const OPTION_GROUP_TAG = 'optgroup';
const SUMMARY_LINE_BREAK = '\n';
const DEFAULT_REBALANCE_SEED = '42';
const CUSTOM_DECKS_ENDPOINT = '/__studio/custom-decks';
const JSON_CONTENT_TYPE = 'application/json';
const ScopeValue = Object.freeze(
    {
        current: 'current',
        selected: 'selected',
        filtered: 'filtered',
    },
);
const ScopePrefix = Object.freeze(
    {
        class: 'class:',
        deck: 'deck:',
        loadout: 'loadout:',
        kind: 'kind:',
    },
);
const ItemKind = Object.freeze(
    {
        weapon: 'weapon',
        armour: 'armour',
        relic: 'relic',
    },
);
const BalanceMode = Object.freeze(
    {
        flat: 'flat',
        percent: 'percent',
    },
);
const CssClass = Object.freeze(
    {
        active: 'is-active',
        hidden: 'hidden',
    },
);

function rebalancedListFileName(target)
{
    return `ashenspire-${target}-list.json`;
}

// The word for the rebalance target (cards or items) in sentences.
function targetNoun(target)
{
    return target === Target.items
        ? StudioText('toolsDialogs.toolsModal.itemsNoun')
        : StudioText('toolsDialogs.toolsModal.cardsNoun');
}

const FIRST_FILE_INDEX = 0;

function allDecksLabel(selectId)
{
    return selectId === ElementId.filterItemDeck
        ? StudioText('toolsDialogs.toolsModal.allItems')
        : StudioText('toolsDialogs.toolsModal.allCards');
}

function deckOptionTag(deck)
{
    if (deck.isActiveDeckList)
    {
        return StudioText('toolsDialogs.toolsModal.deckActiveTag');
    }
    return deck.assignedClassId
        ? StudioText(
            'toolsDialogs.toolsModal.deckClassTag',
            { classId: deck.assignedClassId },
        )
        : '';
}

function deckOptionLabel(deck)
{
    return StudioText(
        'toolsDialogs.toolsModal.deckOption',
        {
            name: deck.name,
            cards: deck.cardIds.length,
            items: 0,
            tag: deckOptionTag(deck),
        },
    );
}

function quotaSumText(mode, sum)
{
    return mode === BalanceMode.flat
        ? StudioText('toolsDialogs.toolsModal.sumFlat', { sum })
        : StudioText('toolsDialogs.toolsModal.sumPercent', { sum });
}

// counts is { key: count }; each non-zero entry is formatted and the entries are joined.
function countLine(counts, formatEntry)
{
    const entries = Object.entries(counts).filter(([, count]) => count > 0).map(formatEntry);
    return entries.join(StudioText('toolsDialogs.toolsModal.countSeparator'))
        || StudioText('toolsDialogs.toolsModal.countNone');
}

function rebalancedText(report, target)
{
    const generated = report.createdCount
        ? StudioText(
            'toolsDialogs.toolsModal.rebalancedGenerated',
            { count: report.createdCount },
        )
        : '';
    const trimmed = report.removedCount
        ? StudioText(
            'toolsDialogs.toolsModal.rebalancedTrimmed',
            { count: report.removedCount },
        )
        : '';
    return StudioText(
        'toolsDialogs.toolsModal.rebalanced',
        {
            count: report.tunedCount,
            target: targetNoun(target),
            generated,
            trimmed,
        },
    );
}

function intoDeckText(deck)
{
    return deck
        ? StudioText(
            'toolsDialogs.toolsModal.generatedInto',
            { name: deck.name },
        )
        : '';
}

function hasOption(select, value)
{
    return [...select.options].some(option => option.value === value);
}

function restoreSelection(select, previous)
{
    if (hasOption(select, previous))
    {
        select.value = previous;
    }
}

function classOptionLabel(classOption)
{
    if (!classOption.custom)
    {
        return classOption.name;
    }
    return StudioText(
        'toolsDialogs.toolsModal.customClassOption',
        { name: classOption.name },
    );
}

// The Auto choice leads the class options.
function fillClassSelect(
    id,
    classes,
    autoLabel,
)
{
    const select = document.getElementById(id);
    if (!select)
    {
        return;
    }
    const previous = select.value;
    select.innerHTML = EMPTY_OPTION_VALUE;
    select.append(new Option(autoLabel, AUTO_VALUE));
    for (const classOption of classes)
    {
        select.append(new Option(classOptionLabel(classOption), classOption.id));
    }
    restoreSelection(select, previous);
}

function fillDeckSelect(
    id,
    noneLabel,
    state,
)
{
    const select = document.getElementById(id);
    if (!select)
    {
        return;
    }
    const previous = select.value;
    select.innerHTML = EMPTY_OPTION_VALUE;
    const noneValue = id === ElementId.filterDeck
        ? ALL_VALUE
        : EMPTY_OPTION_VALUE;
    select.append(new Option(noneLabel, noneValue));
    for (const deck of state.customDecks || [])
    {
        if (resolveStudioDeck(state, deck.id)?.readOnly)
        {
            continue;
        }
        select.append(new Option(deckOptionLabel(deck), deck.id));
    }
    restoreSelection(select, previous);
}

function optionGroupFor(
    select,
    groups,
    name,
)
{
    if (!groups.has(name))
    {
        const group = document.createElement(OPTION_GROUP_TAG);
        group.label = name;
        groups.set(name, group);
        select.append(group);
    }
    return groups.get(name);
}

function appendDeckCatalog(
    select,
    id,
    state,
)
{
    const groups = new Map();
    const withLoadouts = id === ElementId.filterItemDeck;
    for (const row of deckCatalogOptions(state, { withLoadouts }))
    {
        const label = row.value === ALL_VALUE
            ? allDecksLabel(id)
            : row.label;
        const option = new Option(label, row.value);
        if (!row.group)
        {
            select.append(option);
            continue;
        }
        optionGroupFor(
            select,
            groups,
            row.group,
        ).append(option);
    }
}

function manageDecksGroup()
{
    const actions = document.createElement(OPTION_GROUP_TAG);
    actions.label = StudioText('toolsDialogs.toolsModal.actionsGroup');
    const manageLabel = StudioText('toolsDialogs.toolsModal.manageDecks');
    actions.append(new Option(manageLabel, MANAGE_DECKS_VALUE));
    return actions;
}

// The deck filter keeps its choice when it still exists and never rests on Manage decks.
// A rebuild that loses the chosen deck or loadout (it was deleted) falls back to All and tells
// the gallery, so the grid redraws instead of showing the deleted list's members.
export function FillDeckFilter(id, state)
{
    const select = document.getElementById(id);
    if (!select)
    {
        return;
    }
    const previous = select.value;
    select.replaceChildren();
    appendDeckCatalog(
        select,
        id,
        state,
    );
    select.append(manageDecksGroup());
    select.value = hasOption(select, previous)
        ? previous
        : ALL_VALUE;
    if (select.value === MANAGE_DECKS_VALUE)
    {
        select.value = ALL_VALUE;
    }
    select.dataset.previousDeckValue = select.value;
    if (previous && previous !== select.value)
    {
        select.dispatchEvent(new Event(DomEvent.Change));
    }
}

function sumValues(counts)
{
    return Object.values(counts).reduce((total, value) => total + value, 0);
}

function renderQuotaTotals(config, plan)
{
    const unit = config.mode === BalanceMode.flat
        ? StudioText('dialogs.rebalance.unitFlat')
        : StudioText('dialogs.rebalance.unit');
    document.getElementById(ElementId.rebalRankUnit).textContent = unit;
    document.getElementById(ElementId.rebalRarityUnit).textContent = unit;
    const rankTotal = quotaSumText(config.mode, plan.rankSum);
    const rarityTotal = quotaSumText(config.mode, plan.raritySum);
    document.getElementById(ElementId.rebalRankTotal).textContent = rankTotal;
    document.getElementById(ElementId.rebalRarityTotal).textContent = rarityTotal;
}

// The rank and rarity slots the quotas ask for, and how far the scope falls short or over.
function quotaPlan(config, scopedCount)
{
    const rankSum = sumValues(config.rankQuotas);
    const raritySum = sumValues(config.rarityQuotas);
    const effectiveCount = config.mode === BalanceMode.flat
        ? Math.max(
            rankSum,
            raritySum,
            config.targetCount,
        )
        : config.targetCount;
    const rankCounts = ResolveQuotaCounts(
        config.rankQuotas,
        effectiveCount,
        config.mode,
    );
    const rarityCounts = ResolveQuotaCounts(
        config.rarityQuotas,
        effectiveCount,
        config.mode,
    );
    const slots = BuildTargetSlots(rankCounts, rarityCounts);
    return {
        rankSum,
        raritySum,
        rankCounts,
        rarityCounts,
        slots,
        shortage: Math.max(0, slots.length - scopedCount),
        surplus: Math.max(0, scopedCount - slots.length),
    };
}

function shortageNote(
    config,
    shortage,
    target,
)
{
    if (!config.generateShortage)
    {
        return StudioText('toolsDialogs.toolsModal.shortage', { count: shortage });
    }
    return StudioText(
        'toolsDialogs.toolsModal.willGenerate',
        {
            count: shortage,
            target,
        },
    );
}

function surplusNote(
    config,
    surplus,
    target,
)
{
    const tokens = {
        count: surplus,
        target,
    };
    return config.trimSurplus
        ? StudioText('toolsDialogs.toolsModal.willTrim', tokens)
        : StudioText('toolsDialogs.toolsModal.surplusKept', tokens);
}

function quotaNotes(
    config,
    plan,
    target,
)
{
    const notes = [];
    if (plan.shortage > 0)
    {
        notes.push(shortageNote(
            config,
            plan.shortage,
            target,
        ));
    }
    if (plan.surplus > 0)
    {
        notes.push(surplusNote(
            config,
            plan.surplus,
            target,
        ));
    }
    return notes;
}

function quotaLines(plan)
{
    const rankLine = countLine(
        plan.rankCounts,
        ([rank, count]) => StudioText('toolsDialogs.toolsModal.rankCount', { rank, count }),
    );
    const rarityLine = countLine(
        plan.rarityCounts,
        ([rarity, count]) => StudioText('toolsDialogs.toolsModal.rarityCount', { rarity, count }),
    );
    return [
        StudioText('toolsDialogs.toolsModal.summaryRanks', { line: rankLine }),
        StudioText('toolsDialogs.toolsModal.summaryRarity', { line: rarityLine }),
    ];
}

function rebalanceSummary(
    config,
    plan,
    scopedCount,
    target,
)
{
    const scopeTokens = {
        count: scopedCount,
        target,
        slots: plan.slots.length,
    };
    return [
        StudioText('toolsDialogs.toolsModal.summaryScope', scopeTokens),
        ...quotaLines(plan),
        ...quotaNotes(
            config,
            plan,
            target,
        ),
    ].join(SUMMARY_LINE_BREAK);
}

function toggleElementClass(
    id,
    className,
    enabled,
)
{
    document.getElementById(id).classList.toggle(className, enabled);
}

function knownTarget(target)
{
    return target === Target.items
        ? Target.items
        : Target.cards;
}

export function downloadJsonFile(filename, data)
{
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: JSON_CONTENT_TYPE });
    const a = document.createElement(DomTag.Anchor);
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Initialize and wire the Auto-Balance, Batch Generator, and Custom Decks & Classes modals.
 */
export function initStudioToolsModals(ctx)
{
    const {
        state,
        isLocalServer,
        pushHistory,
        saveDraft,
        syncAllViews,
        toast,
        normalizeStudioCard,
        deriveFaceFromDef,
        getFilteredCards,
        getFilteredItems,
        studioCardOverrides,
        classRecords,
        importBundleText,
    } = ctx;

    let rebalTarget = Target.cards;
    let genTarget = Target.cards;
    let balanceSelection = new Set();
    let balanceItemSelection = new Set();
    let focusedRebalanceUi = null;
    const READ_ONLY_DECK_MESSAGE = StudioText('toolsDialogs.toolsModal.readOnlyDeck');
    const writableDeck = id =>
    {
        const view = resolveStudioDeck(state, id);
        if (!view)
        {
            toast(StudioText('toolsDialogs.toolsModal.deckGone'));
            return null;
        }
        if (view.readOnly)
        {
            toast(READ_ONLY_DECK_MESSAGE);
            return null;
        }
        return state.customDecks.find(deck => deck.id === id) || null;
    };

    // The game's classes, the custom ones, then the shared (classless) choice.
    const allClassOptions = () =>
    [
        ...classRecords().map(row => (
            {
                id: row.id,
                name: row.name,
                custom: !row.builtin,
            }
        )),
        {
            id: SHARED_CLASS_ID,
            name: SHARED_CLASS_ID[0].toUpperCase() + SHARED_CLASS_ID.slice(1),
            custom: false,
        },
    ];

    function populateWeaponTypeOptions()
    {
        const sel = document.getElementById(ElementId.genItemWeaponType);
        if (!sel || sel.options.length > 1)
        {
            return;
        }
        for (const [key, row] of Object.entries(GEAR_TYPES.weaponTypes || {}))
        {
            sel.append(new Option(row.label || key, key));
        }
    }

    function currentStanceChoices()
    {
        const list = typeof ctx.stanceChoices === 'function'
            ? ctx.stanceChoices()
            : GENERATOR_STANCES.map(id => ({
                value: id,
                label: id[0].toUpperCase() + id.slice(1),
            }));
        return list.filter(option => !option.tag || IsTagActiveInStudio(option.tag));
    }

    function fillAutoSelect(selectId, choices)
    {
        const sel = document.getElementById(selectId);
        if (!sel)
        {
            return;
        }
        const prev = sel.value || AUTO_VALUE;
        sel.replaceChildren(new Option(StudioText('dialogs.batchGenerate.auto'), AUTO_VALUE));
        for (const choice of choices)
        {
            sel.append(new Option(choice.label, choice.id));
        }
        sel.value = [...sel.options].some(opt => opt.value === prev)
            ? prev
            : AUTO_VALUE;
    }

    function populateBatchTagCriteria()
    {
        fillAutoSelect(ElementId.genCardSchool, ActiveSchoolChoices({ includeNone: false }));
        fillAutoSelect(ElementId.genCardCamp, ActiveBatchCampChoices());
        const typeChoices = [
            {
                id: 'attack',
                tag: 'classification.attack',
                label: StudioText('dialogs.batchGenerate.cardCriteria.attack'),
            },
            {
                id: 'skill',
                tag: 'classification.skill',
                label: StudioText('dialogs.batchGenerate.cardCriteria.skill'),
            },
        ].filter(entry => IsTagActiveInStudio(entry.tag));
        fillAutoSelect(ElementId.genCardType, typeChoices);
        fillAutoSelect(ElementId.genCardTargeting, ActiveTargetingChoices());
        const kwHost = document.getElementById('gen-card-keywords');
        if (kwHost)
        {
            const checked = new Set(
                [...kwHost.querySelectorAll(CHECKED_INPUT_SELECTOR)]
                    .filter(input => input.checked)
                    .map(input => input.value),
            );
            kwHost.replaceChildren();
            for (const option of ActiveKeywordChoices())
            {
                const label = document.createElement(DomTag.Label);
                label.className = STANCE_CHECK_CLASS;
                const input = document.createElement(DomTag.Input);
                input.type = InputType.checkbox;
                input.value = option.id;
                input.checked = checked.has(option.id);
                label.append(
                    input,
                    document.createTextNode(`${STANCE_LABEL_SPACE}${option.label}`),
                );
                kwHost.append(label);
            }
        }
    }

    function populateCardStanceOptions()
    {
        const host = document.getElementById(ElementId.genCardStances);
        if (!host)
        {
            return;
        }
        const checked = new Set(
            [...host.querySelectorAll(CHECKED_INPUT_SELECTOR)]
                .filter(input => input.checked)
                .map(input => input.value),
        );
        host.replaceChildren();
        for (const option of currentStanceChoices())
        {
            const label = document.createElement(DomTag.Label);
            label.className = STANCE_CHECK_CLASS;
            const input = document.createElement(DomTag.Input);
            input.type = InputType.checkbox;
            input.value = option.value;
            input.checked = checked.has(option.value);
            label.append(
                input,
                document.createTextNode(`${STANCE_LABEL_SPACE}${option.label}`),
            );
            host.append(label);
        }
    }

    function populateDeckAndClassDropdowns()
    {
        const classes = allClassOptions();
        fillClassSelect(
            ElementId.genCardClass,
            classes,
            StudioText('dialogs.batchGenerate.auto'),
        );
        fillDeckSelect(
            ElementId.genDeck,
            StudioText('dialogs.batchGenerate.noDeck'),
            state,
        );
        populateBatchTagCriteria();
        populateCardStanceOptions();
        for (const id of [ElementId.filterDeck, ElementId.filterItemDeck])
        {
            FillDeckFilter(id, state);
        }
    }

    // -------------------------------------------------------------------------
    // Save / Export / Load JSON Bundle helpers
    // -------------------------------------------------------------------------
    async function saveBundleToRepo(bundle, path = DEFAULT_CUSTOM_DECKS_PATH)
    {
        if (!isLocalServer)
        {
            toast(StudioText('toolsDialogs.toolsModal.saveNeedsLocal'));
            return false;
        }
        try
        {
            const r = await fetch(CUSTOM_DECKS_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': JSON_CONTENT_TYPE },
                body: JSON.stringify({ path, bundle }),
            });
            const data = await r.json();
            if (!r.ok || !data.ok)
            {
                throw new Error(
                    data.error || StudioText(
                        'toolsDialogs.toolsModal.httpError',
                        { status: r.status },
                    ),
                );
            }
            toast(StudioText(
                'toolsDialogs.toolsModal.savedToRepo',
                {
                    path: data.path,
                    cards: data.cardCount,
                    items: data.itemCount,
                    decks: data.deckCount,
                },
            ));
            return true;
        }
        catch (err)
        {
            toast(StudioText(
                'toolsDialogs.toolsModal.saveFailed',
                { message: err.message },
            ));
            return false;
        }
    }

    function wireFileLoadInput(inputId)
    {
        const input = document.getElementById(inputId);
        input?.addEventListener(DomEvent.Change, async () =>
        {
            const file = input.files?.[FIRST_FILE_INDEX];
            input.value = EMPTY_OPTION_VALUE;
            if (file)
            {
                importBundleText(await file.text());
            }
        });
    }

    // -------------------------------------------------------------------------
    // 1. AUTO-BALANCE MODAL
    // -------------------------------------------------------------------------
    function populateRebalanceScopes()
    {
        const sel = document.getElementById(ElementId.rebalScope);
        if (!sel)
        {
            return;
        }
        const prev = sel.value;
        sel.innerHTML = '';
        if (rebalTarget === Target.cards)
        {
            const current = state.cards.find(card => card.id === state.selectedCardId);
            if (current)
            {
                sel.append(new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeCurrentCard',
                        { name: current.name },
                    ),
                    ScopeValue.current,
                ));
            }
            if (balanceSelection.size)
            {
                sel.append(new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeSelectedCards',
                        { count: balanceSelection.size },
                    ),
                    ScopeValue.selected,
                ));
            }
            sel.append(new Option(
                StudioText(
                    'toolsDialogs.toolsModal.scopeAllCards',
                    { count: state.cards.length },
                ),
                ALL_VALUE,
            ));
            sel.append(
                new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeFiltered',
                        { count: getFilteredCards().length },
                    ),
                    ScopeValue.filtered,
                ),
            );
            const activeDeck = (state.customDecks || []).find((d) => d.isActiveDeckList);
            if (activeDeck)
            {
                sel.append(
                    new Option(
                        StudioText(
                            'toolsDialogs.toolsModal.scopeActiveDeck',
                            {
                                name: activeDeck.name,
                                count: activeDeck.cardIds.length,
                            },
                        ),
                        `${ScopePrefix.deck}${activeDeck.id}`,
                    ),
                );
            }
            for (const c of allClassOptions())
            {
                const cnt =
                    state.cards.filter((card) => (card.class || SHARED_CLASS_ID) === c.id).length;
                sel.append(new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeClass',
                        {
                            name: c.name,
                            count: cnt,
                        },
                    ),
                    `${ScopePrefix.class}${c.id}`,
                ));
            }
            for (const d of state.customDecks || [])
            {
                if (d.isActiveDeckList)
                {
                    continue;
                }
                sel.append(
                    new Option(
                        StudioText(
                            'toolsDialogs.toolsModal.scopeCustomDeck',
                            {
                                name: d.name,
                                count: d.cardIds.length,
                            },
                        ),
                        `${ScopePrefix.deck}${d.id}`,
                    ),
                );
            }
        }
        else
        {
            const kindCount = kind => state.items.filter((i) => i.kind === kind).length;
            const current = state.items.find(item => item.key === state.selectedItemKey);
            if (current)
            {
                sel.append(new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeCurrentItem',
                        { name: current.name },
                    ),
                    ScopeValue.current,
                ));
            }
            sel.append(new Option(
                StudioText(
                    'toolsDialogs.toolsModal.scopeAllItems',
                    { count: state.items.length },
                ),
                ALL_VALUE,
            ));
            if (balanceItemSelection.size)
            {
                sel.append(new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeSelectedItems',
                        { count: balanceItemSelection.size },
                    ),
                    ScopeValue.selected,
                ));
            }
            sel.append(
                new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeFiltered',
                        { count: getFilteredItems().length },
                    ),
                    ScopeValue.filtered,
                ),
            );
            sel.append(
                new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeWeapons',
                        { count: kindCount(ItemKind.weapon) },
                    ),
                    `${ScopePrefix.kind}${ItemKind.weapon}`,
                ),
            );
            sel.append(
                new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeArmours',
                        { count: kindCount(ItemKind.armour) },
                    ),
                    `${ScopePrefix.kind}${ItemKind.armour}`,
                ),
            );
            sel.append(
                new Option(
                    StudioText(
                        'toolsDialogs.toolsModal.scopeRelics',
                        { count: kindCount(ItemKind.relic) },
                    ),
                    `${ScopePrefix.kind}${ItemKind.relic}`,
                ),
            );
            for (const d of ListLoadouts())
            {
                sel.append(
                    new Option(
                        StudioText(
                            'toolsDialogs.toolsModal.scopeCustomDeck',
                            {
                                name: d.name,
                                count: d.itemKeys.length,
                            },
                        ),
                        `${ScopePrefix.loadout}${d.id}`,
                    ),
                );
            }
        }
        if ([...sel.options].some((o) => o.value === prev))
        {
            sel.value = prev;
        }
    }

    function scopedEntriesForRebalance()
    {
        const scope = document.getElementById(ElementId.rebalScope)?.value || ALL_VALUE;
        if (rebalTarget === Target.cards)
        {
            if (scope === ScopeValue.current)
            {
                return state.cards.filter(card => card.id === state.selectedCardId);
            }
            if (scope === ScopeValue.selected)
            {
                return state.cards.filter(card => balanceSelection.has(card.id));
            }
            if (scope === ScopeValue.filtered)
            {
                return getFilteredCards();
            }
            if (scope.startsWith(ScopePrefix.class))
            {
                const cls = scope.slice(ScopePrefix.class.length);
                return state.cards.filter((c) => (c.class || SHARED_CLASS_ID) === cls);
            }
            if (scope.startsWith(ScopePrefix.deck))
            {
                const deck = (state.customDecks || []).find((d) =>
                    d.id === scope.slice(ScopePrefix.deck.length)
                );
                const set = new Set(deck?.cardIds || []);
                return state.cards.filter((c) => set.has(c.id));
            }
            return [...state.cards];
        }
        if (scope === ScopeValue.current)
        {
            return state.items.filter(item => item.key === state.selectedItemKey);
        }
        if (scope === ScopeValue.selected)
        {
            return state.items.filter(item => balanceItemSelection.has(item.key));
        }
        if (scope === ScopeValue.filtered)
        {
            return getFilteredItems();
        }
        if (scope.startsWith(ScopePrefix.kind))
        {
            const kind = scope.slice(ScopePrefix.kind.length);
            return state.items.filter((i) => i.kind === kind);
        }
        if (scope.startsWith(ScopePrefix.loadout))
        {
            const loadout = GetLoadout(scope.slice(ScopePrefix.loadout.length));
            const set = new Set(loadout?.itemKeys || []);
            return state.items.filter((i) => set.has(i.key));
        }
        return [...state.items];
    }

    function loadRebalanceDefaults()
    {
        const preset = rebalTarget === Target.cards
            ? DEFAULT_CARD_BALANCE_PRESET
            : DEFAULT_ITEM_BALANCE_PRESET;
        document.getElementById(ElementId.rebalMode).value = preset.mode;
        for (let r = 0; r <= 5; r++)
        {
            document.getElementById(`${RANK_INPUT_PREFIX}${r}`).value = String(
                preset.ranks[r] ?? 0,
            );
        }
        document.getElementById(ElementId.rebalRarCommon).value = String(
            preset.rarities.common ?? 0,
        );
        document.getElementById(ElementId.rebalRarUncommon).value = String(
            preset.rarities.uncommon ?? 0,
        );
        document.getElementById(ElementId.rebalRarRare).value = String(preset.rarities.rare ?? 0);
        document.getElementById(ElementId.rebalRarBoss).value = String(preset.rarities.boss ?? 0);
        document.getElementById(ElementId.rebalAimMax).checked = preset.aimMaxCp;
        document.getElementById(ElementId.rebalNaming).checked = preset.applyNaming;
        document.getElementById(ElementId.rebalGenShortage).checked = preset.generateShortage;
        document.getElementById(ElementId.rebalTrimSurplus).checked = preset.trimSurplus;
        document.getElementById(ElementId.rebalSeed).value = String(preset.seed);
        const scoped = scopedEntriesForRebalance();
        document.getElementById(ElementId.rebalCount).value = String(Math.max(1, scoped.length));
        updateRebalancePreview();
    }

    function readRebalanceForm()
    {
        const mode = document.getElementById(ElementId.rebalMode).value === BalanceMode.flat
            ? BalanceMode.flat
            : BalanceMode.percent;
        const targetCount = Math.max(
            1,
            Math.round(Number(document.getElementById(ElementId.rebalCount).value) || 1),
        );
        const rankQuotas = {};
        for (let r = 0; r <= 5; r++)
        {
            rankQuotas[r] = Math.max(
                0,
                Number(document.getElementById(`${RANK_INPUT_PREFIX}${r}`).value) || 0,
            );
        }
        const rarityQuotas = {
            common: Math.max(
                0,
                Number(document.getElementById(ElementId.rebalRarCommon).value) || 0,
            ),
            uncommon: Math.max(
                0,
                Number(document.getElementById(ElementId.rebalRarUncommon).value) || 0,
            ),
            rare: Math.max(0, Number(document.getElementById(ElementId.rebalRarRare).value) || 0),
            ...(rebalTarget === Target.items
                ? {
                    boss: Math.max(
                        0,
                        Number(document.getElementById(ElementId.rebalRarBoss).value) || 0,
                    ),
                }
                : {}),
        };
        return {
            mode,
            targetCount,
            rankQuotas,
            rarityQuotas,
            aimMaxCp: document.getElementById(ElementId.rebalAimMax).checked,
            applyNaming: document.getElementById(ElementId.rebalNaming).checked,
            generateShortage: document.getElementById(ElementId.rebalGenShortage).checked,
            trimSurplus: document.getElementById(ElementId.rebalTrimSurplus).checked,
            seed: document.getElementById(ElementId.rebalSeed).value.trim()
                || DEFAULT_REBALANCE_SEED,
        };
    }

    // Selected and current scopes always match their entry count, so the pool controls lock.
    function syncSelectedScopeControls()
    {
        const scope = document.getElementById(ElementId.rebalScope).value;
        const selectedScope = [ScopeValue.selected, ScopeValue.current].includes(scope);
        document.getElementById(ElementId.rebalCount).disabled = selectedScope;
        document.getElementById(ElementId.rebalGenShortage).disabled = selectedScope;
        document.getElementById(ElementId.rebalTrimSurplus).disabled = selectedScope;
        if (!selectedScope)
        {
            return false;
        }
        const count = String(scopedEntriesForRebalance().length);
        document.getElementById(ElementId.rebalCount).value = count;
        document.getElementById(ElementId.rebalGenShortage).checked = false;
        document.getElementById(ElementId.rebalTrimSurplus).checked = false;
        return true;
    }

    function updateRebalancePreview()
    {
        const selectedScope = syncSelectedScopeControls();
        const config = readRebalanceForm();
        const scoped = scopedEntriesForRebalance();
        if (selectedScope)
        {
            Object.assign(config, {
                targetCount: scoped.length,
                generateShortage: false,
                trimSurplus: false,
            });
        }
        const plan = quotaPlan(config, scoped.length);
        renderQuotaTotals(config, plan);
        const target = targetNoun(rebalTarget);
        const summary = rebalanceSummary(
            config,
            plan,
            scoped.length,
            target,
        );
        document.getElementById(ElementId.rebalPreviewSummary).textContent = summary;
    }

    function setRebalanceTarget(target)
    {
        rebalTarget = knownTarget(target);
        const title = rebalTarget === Target.cards
            ? StudioText('dialogs.rebalance.heading')
            : StudioText('dialogs.rebalance.headingItems');
        document.getElementById(ElementId.rebalanceModalTitle).textContent = title;
        toggleElementClass(
            ElementId.rebalTargetCards,
            CssClass.active,
            rebalTarget === Target.cards,
        );
        toggleElementClass(
            ElementId.rebalTargetItems,
            CssClass.active,
            rebalTarget === Target.items,
        );
        toggleElementClass(
            ElementId.rebalRarBossWrap,
            CssClass.hidden,
            rebalTarget !== Target.items,
        );
        populateRebalanceScopes();
        ctx.refreshRebalanceStances?.();
        loadRebalanceDefaults();
        focusedRebalanceUi?.reset();
    }

    function openRebalanceModal(target = Target.cards)
    {
        balanceSelection = new Set();
        balanceItemSelection = new Set();
        setRebalanceTarget(target);
        document.getElementById(ElementId.rebalScope).value = ALL_VALUE;
        updateRebalancePreview();
        focusedRebalanceUi.open();
    }

    function openBalanceSelection(ids)
    {
        balanceItemSelection = new Set();
        const present = new Set(state.cards.map(card => card.id));
        balanceSelection = new Set(ids.filter(id => present.has(id)));
        if (!balanceSelection.size)
        {
            toast(StudioText('toolsDialogs.toolsModal.selectCardsFirst'));
            return;
        }
        setRebalanceTarget(Target.cards);
        document.getElementById(ElementId.rebalScope).value = ScopeValue.selected;
        document.getElementById(ElementId.rebalCount).value = String(balanceSelection.size);
        updateRebalancePreview();
        focusedRebalanceUi.open();
    }

    function openBalanceItems(keys)
    {
        balanceSelection = new Set();
        const present = new Set(state.items.map(item => item.key));
        balanceItemSelection = new Set(keys.filter(key => present.has(key)));
        if (!balanceItemSelection.size)
        {
            toast(StudioText('toolsDialogs.toolsModal.selectItemFirst'));
            return;
        }
        setRebalanceTarget(Target.items);
        document.getElementById(ElementId.rebalScope).value = ScopeValue.selected;
        document.getElementById(ElementId.rebalCount).value = String(balanceItemSelection.size);
        updateRebalancePreview();
        focusedRebalanceUi.open();
    }

    function applyPoolRebalance()
    {
        // Generation/trimming is an explicit Advanced pool operation; selected scopes always
        // use staged editing.
        if (
            !document.getElementById(ElementId.rebalPoolMode)?.checked
            || [ScopeValue.selected, ScopeValue.current].includes(
                document.getElementById(ElementId.rebalScope).value,
            )
        )
        {
            return;
        }
        const cfg = readRebalanceForm();
        const scope = document.getElementById(ElementId.rebalScope).value || ALL_VALUE;
        const scoped = scopedEntriesForRebalance();
        if (scope === ScopeValue.selected)
        {
            Object.assign(cfg, {
                targetCount: scoped.length,
                generateShortage: false,
                trimSurplus: false,
            });
        }
        if (!scoped.length && !cfg.generateShortage)
        {
            toast(StudioText('toolsDialogs.toolsModal.nothingInScope'));
            return;
        }
        const loadoutTarget = scope.startsWith(ScopePrefix.loadout)
            ? GetLoadout(scope.slice(ScopePrefix.loadout.length))
            : null;
        let deckTarget = scope.startsWith(ScopePrefix.deck)
            ? (state.customDecks || []).find((d) => d.id === scope.slice(ScopePrefix.deck.length))
            : null;
        if (scope.startsWith(ScopePrefix.deck))
        {
            const view = resolveStudioDeck(state, scope.slice(ScopePrefix.deck.length));
            if (!view)
            {
                toast(StudioText('toolsDialogs.toolsModal.scopeDeckGone'));
                return;
            }
            const slots = BuildTargetSlots(
                ResolveQuotaCounts(cfg.rankQuotas, cfg.targetCount, cfg.mode),
                ResolveQuotaCounts(cfg.rarityQuotas, cfg.targetCount, cfg.mode),
            );
            if (view.readOnly && cfg.generateShortage && slots.length > scoped.length)
            {
                toast(READ_ONLY_DECK_MESSAGE);
                return;
            }
        }
        pushHistory();

        if (rebalTarget === Target.cards)
        {
            const defaultClass = scope.startsWith(ScopePrefix.class)
                ? scope.slice(ScopePrefix.class.length)
                : (deckTarget?.assignedClassId || scoped[0]?.class || SHARED_CLASS_ID);
            const res = AutoBalanceCards(scoped, {
                ...cfg,
                scoring: state.scoring,
                defaultClass,
                faceOf: (def) => deriveFaceFromDef(def),
            });
            const selectedScope = scope === ScopeValue.selected
                ? new Set(scoped.map(card => card.id))
                : null;
            const updatedMap = new Map(
                res.updated.filter(card => !selectedScope || selectedScope.has(card.id)).map((c) =>
                {
                    const normalized = normalizeStudioCard(c);
                    ctx.prepareSubclassEdit?.(normalized);
                    return [c.id, normalized];
                }),
            );
            // Quota trimming explicitly authorizes these IDs (including Core cards),
            // and must remove their references from every list, not only this scope.
            Object.assign(state, removeCardsAndReferences(state, res.removedIds).nextState);
            deckTarget = scope.startsWith(ScopePrefix.deck)
                ? (state.customDecks || []).find((d) =>
                    d.id === scope.slice(ScopePrefix.deck.length)
                )
                : null;
            state.cards = state.cards
                .map((c) => updatedMap.get(c.id) || c);
            for (const gen of res.created)
            {
                const norm = normalizeStudioCard(gen);
                state.cards.unshift(norm);
                if (deckTarget && !deckTarget.cardIds.includes(norm.id))
                {
                    deckTarget.cardIds.push(norm.id);
                }
            }
            studioCardOverrides.clear();
            syncAllViews();
            saveDraft({ autoName: false });
            document.getElementById(ElementId.rebalanceModal).close();
            toast(rebalancedText(res.report, rebalTarget));
        }
        else
        {
            const defaultKind = scope.startsWith(ScopePrefix.kind)
                ? scope.slice(ScopePrefix.kind.length)
                : ItemKind.weapon;
            const res = AutoBalanceItems(scoped, {
                ...cfg,
                scoring: state.scoring,
                rules: state.itemRules,
                defaultKind,
            });
            const updatedMap = new Map(res.updated.map((it) => [it.key, it]));
            const removedSet = new Set(res.removedKeys);
            state.items = state.items
                .filter((it) => !removedSet.has(it.key))
                .map((it) => updatedMap.get(it.key) || it);
            for (const gen of res.created)
            {
                state.items.unshift(gen);
            }
            if (loadoutTarget)
            {
                RunWithoutUndoPoint(() =>
                {
                    AddItemsToLoadout(loadoutTarget.id, res.created.map((gen) => gen.key));
                    RemoveItemsFromLoadout(loadoutTarget.id, [...removedSet]);
                });
            }
            syncAllViews();
            saveDraft({ autoName: false });
            document.getElementById(ElementId.rebalanceModal).close();
            toast(rebalancedText(res.report, rebalTarget));
        }
    }

    // -------------------------------------------------------------------------
    // 2. BATCH PROCEDURAL GENERATOR MODAL
    // -------------------------------------------------------------------------
    function setGeneratorTarget(target)
    {
        genTarget = knownTarget(target);
        const title = genTarget === Target.cards
            ? StudioText('dialogs.batchGenerate.heading')
            : StudioText('dialogs.batchGenerate.headingItems');
        document.getElementById(ElementId.generateModalTitle).textContent = title;
        toggleElementClass(
            ElementId.genTargetCards,
            CssClass.active,
            genTarget === Target.cards,
        );
        toggleElementClass(
            ElementId.genTargetItems,
            CssClass.active,
            genTarget === Target.items,
        );
        toggleElementClass(
            ElementId.genCardFields,
            CssClass.hidden,
            genTarget !== Target.cards,
        );
        toggleElementClass(
            ElementId.genItemFields,
            CssClass.hidden,
            genTarget !== Target.items,
        );
        populateWeaponTypeOptions();
        populateDeckAndClassDropdowns();
    }

    function openGenerateModal(target = Target.cards)
    {
        setGeneratorTarget(target);
        document.getElementById(ElementId.generateModal).showModal();
    }

    function runBatchGenerate()
    {
        const count = Math.max(
            1,
            Math.min(
                100,
                Math.round(Number(document.getElementById(ElementId.genCount).value) || 5),
            ),
        );
        const seed = document.getElementById(ElementId.genSeed).value.trim()
            || String(Date.now().toString(36));
        const deckId = document.getElementById(ElementId.genDeck).value;
        const deck = deckId ? writableDeck(deckId) : null;
        if (deckId && !deck)
        {
            return;
        }
        const rankVal = document.getElementById(ElementId.genRank).value;
        const rank = rankVal === AUTO_VALUE ? AUTO_VALUE : Number(rankVal);
        const aimMaxCp = document.getElementById(ElementId.genAimMax).checked;
        const applyNaming = document.getElementById(ElementId.genNaming).checked;

        pushHistory();
        if (genTarget === Target.cards)
        {
            const stances = [...document.querySelectorAll(CHECKED_STANCES_SELECTOR)].map((
                el,
            ) => el.value);
            const keywords = [...document.querySelectorAll(CHECKED_KEYWORDS_SELECTOR)].map(
                (el) => el.value,
            );
            const effVal = document.getElementById(ElementId.genCardEffects).value;
            const choices = currentStanceChoices();
            const allowedStances = choices.map(option => option.value);
            const stanceTags = ctx.stanceTagMap?.() ?? null;
            const { cards } = GenerateCardBatch(
                {
                    count,
                    seed,
                    cls: document.getElementById(ElementId.genCardClass).value,
                    rarity: document.getElementById(ElementId.genCardRarity).value,
                    rank,
                    type: document.getElementById(ElementId.genCardType).value,
                    camp: document.getElementById(ElementId.genCardCamp).value,
                    school: document.getElementById(ElementId.genCardSchool).value,
                    effectCount: effVal === AUTO_VALUE ? AUTO_VALUE : Number(effVal),
                    targeting: document.getElementById(ElementId.genCardTargeting).value,
                    stances,
                    keywords,
                    aimMaxCp,
                    applyNaming,
                    idPrefix: `gen_${Date.now().toString(36)}`,
                },
                {
                    scoring: state.scoring,
                    allowedStances,
                    stanceTags,
                    allowedSchools: ActiveSchoolChoices({ includeNone: false }).map(entry => entry.id),
                    allowedCamps: ActiveBatchCampChoices().map(entry => entry.id),
                    allowedTargeting: ActiveTargetingChoices().map(entry => entry.id),
                    allowedKeywords: ActiveKeywordChoices().map(entry => entry.id),
                    allowedEffects: ActiveRiderEffectChoices().map(entry => entry.id),
                    allowedStatuses: ActiveStatusChoices().map(entry => entry.id),
                },
            );

            for (const raw of cards.reverse())
            {
                const card = normalizeStudioCard({
                    ...raw,
                    _custom: true,
                    _generated: true,
                    _edited: true,
                    _autoName: applyNaming,
                });
                state.cards.unshift(card);
                if (deck && !deck.cardIds.includes(card.id))
                {
                    deck.cardIds.push(card.id);
                }
            }
            if (cards.length)
            {
                ctx.selectCard(state.cards[0].id, SelectionOptions.DeferredReveal);
            }
            studioCardOverrides.clear();
            syncAllViews();
            populateDeckAndClassDropdowns();
            saveDraft({ autoName: false });
            document.getElementById(ElementId.generateModal).close();
            toast(StudioText(
                'toolsDialogs.toolsModal.generatedCards',
                {
                    count: cards.length,
                    into: intoDeckText(deck),
                },
            ));
        }
        else
        {
            const traitsVal = document.getElementById(ElementId.genItemTraits).value;
            const { items } = GenerateItemBatch(
                {
                    count,
                    seed,
                    kind: document.getElementById(ElementId.genItemKind).value,
                    rarity: document.getElementById(ElementId.genItemRarity).value,
                    rank,
                    gearType: document.getElementById(ElementId.genItemWeaponType).value,
                    gearGroup: document.getElementById(ElementId.genItemArmourGroup).value,
                    range: document.getElementById(ElementId.genItemRange).value,
                    element: document.getElementById(ElementId.genItemElement).value,
                    traitCount: traitsVal === AUTO_VALUE ? AUTO_VALUE : Number(traitsVal),
                    relicMode: document.getElementById(ElementId.genItemRelicMode).value,
                    aimMaxCp,
                    applyNaming,
                    idPrefix: `genItem_${Date.now().toString(36)}`,
                },
                { scoring: state.scoring, rules: state.itemRules },
            );

            for (const entry of items.reverse())
            {
                state.items.unshift(entry);
            }
            if (items.length)
            {
                ctx.selectItem(state.items[0].key, SelectionOptions.DeferredReveal);
            }
            syncAllViews();
            populateDeckAndClassDropdowns();
            saveDraft({ autoName: false });
            document.getElementById(ElementId.generateModal).close();
            toast(StudioText(
                'toolsDialogs.toolsModal.generatedItems',
                {
                    count: items.length,
                    into: intoDeckText(deck),
                },
            ));
        }
    }

    // -------------------------------------------------------------------------
    // Wire Events
    // -------------------------------------------------------------------------
    focusedRebalanceUi = InitFocusedRebalanceUi({
        ...ctx,
        getTarget: () => rebalTarget,
        scopedEntries: scopedEntriesForRebalance,
        refreshLegacy: updateRebalancePreview,
        applyPool: applyPoolRebalance,
    });
    document.getElementById(ElementId.btnAutoBalanceCards)?.addEventListener(
        DomEvent.Click,
        () => openRebalanceModal(Target.cards),
    );
    document.getElementById(ElementId.btnAutoBalanceItems)?.addEventListener(
        DomEvent.Click,
        () => openRebalanceModal(Target.items),
    );
    document.getElementById(ElementId.rebalTargetCards)?.addEventListener(
        DomEvent.Click,
        () => setRebalanceTarget(Target.cards),
    );
    document.getElementById(ElementId.rebalTargetItems)?.addEventListener(
        DomEvent.Click,
        () => setRebalanceTarget(Target.items),
    );
    document.getElementById(ElementId.btnRebalDefaults)?.addEventListener(DomEvent.Click, () =>
    {
        loadRebalanceDefaults();
        focusedRebalanceUi.reset({ defaults: true });
    });
    document.getElementById(ElementId.btnRebalApply)?.addEventListener(
        DomEvent.Click,
        focusedRebalanceUi.apply,
    );
    document.getElementById(ElementId.btnRebalExportJson)?.addEventListener(DomEvent.Click, () =>
    {
        const entries = scopedEntriesForRebalance();
        const bundle = buildStudioBundle({
            name: StudioText(
                'toolsDialogs.toolsModal.rebalancedBundleName',
                { target: targetNoun(rebalTarget) },
            ),
            cards: rebalTarget === Target.cards ? entries : null,
            items: rebalTarget === Target.items ? entries : null,
            customClasses: state.customClasses || [],
            customDecks: state.customDecks || [],
        });
        downloadJsonFile(rebalancedListFileName(rebalTarget), bundle);
        toast(StudioText(
            'toolsDialogs.toolsModal.exportedEntries',
            {
                count: entries.length,
                target: targetNoun(rebalTarget),
            },
        ));
    });
    wireFileLoadInput(ElementId.inputRebalLoadJson);
    document.getElementById(ElementId.btnRebalSaveRepo)?.addEventListener(
        DomEvent.Click,
        () =>
            saveBundleToRepo(
                currentStudioBundle(
                    state,
                    ListLoadouts(),
                    StudioText('toolsDialogs.toolsModal.rebalancedStudioBundle'),
                ),
            ),
    );

    for (
        const id of [
            ElementId.rebalScope,
            ElementId.rebalMode,
            ElementId.rebalCount,
            ElementId.rebalSeed,
            ElementId.rebalRank0,
            ElementId.rebalRank1,
            ElementId.rebalRank2,
            ElementId.rebalRank3,
            ElementId.rebalRank4,
            ElementId.rebalRank5,
            ElementId.rebalRarCommon,
            ElementId.rebalRarUncommon,
            ElementId.rebalRarRare,
            ElementId.rebalRarBoss,
            ElementId.rebalAimMax,
            ElementId.rebalNaming,
            ElementId.rebalGenShortage,
            ElementId.rebalTrimSurplus,
        ]
    )
    {
        const el = document.getElementById(id);
        if (!el)
        {
            continue;
        }
        el.addEventListener(DomEvent.Input, () =>
        {
            if (id === ElementId.rebalScope)
            {
                const scoped = scopedEntriesForRebalance();
                if (scoped.length)
                {
                    document.getElementById(ElementId.rebalCount).value = String(scoped.length);
                }
            }
            updateRebalancePreview();
        });
        el.addEventListener(DomEvent.Change, () =>
        {
            if (id === ElementId.rebalScope)
            {
                const scoped = scopedEntriesForRebalance();
                if (scoped.length)
                {
                    document.getElementById(ElementId.rebalCount).value = String(scoped.length);
                }
            }
            updateRebalancePreview();
        });
    }

    document.getElementById(ElementId.btnBatchGenerateCards)?.addEventListener(
        DomEvent.Click,
        () => openGenerateModal(Target.cards),
    );
    document.getElementById(ElementId.btnBatchGenerateItems)?.addEventListener(
        DomEvent.Click,
        () => openGenerateModal(Target.items),
    );
    document.getElementById(ElementId.genTargetCards)?.addEventListener(
        DomEvent.Click,
        () => setGeneratorTarget(Target.cards),
    );
    document.getElementById(ElementId.genTargetItems)?.addEventListener(
        DomEvent.Click,
        () => setGeneratorTarget(Target.items),
    );
    document.getElementById(ElementId.btnGenRun)?.addEventListener(
        DomEvent.Click,
        runBatchGenerate,
    );

    for (
        const [id, context] of [
            [ElementId.filterDeck, Target.cards],
            [ElementId.filterItemDeck, Target.items],
        ]
    )
    {
        const select = document.getElementById(id);
        select?.addEventListener(DomEvent.Focus, () =>
        {
            if (select.value !== MANAGE_DECKS_VALUE)
            {
                select.dataset.previousDeckValue = select.value;
            }
        });
        select?.addEventListener(DomEvent.Change, () =>
        {
            if (select.value === MANAGE_DECKS_VALUE)
            {
                const previous = select.dataset.previousDeckValue;
                const restored =
                    [...select.options].some(option =>
                            option.value === previous && previous !== MANAGE_DECKS_VALUE
                        )
                        ? previous
                        : ALL_VALUE;
                select.value = restored;
                ctx.onDeckFilterChange?.({ context, id: restored, manage: true });
                return;
            }
            select.dataset.previousDeckValue = select.value;
            if (context === Target.items)
            {
                ctx.renderItemsGrid?.();
            }
            else
            {
                ctx.renderCardsGrid?.();
            }
            ctx.onDeckFilterChange?.({ context, id: select.value });
        });
    }

    OnLoadoutsChanged(populateDeckAndClassDropdowns);

    return {
        populateDeckAndClassDropdowns,
        openBalanceSelection,
        openBalanceItems,
    };
}
