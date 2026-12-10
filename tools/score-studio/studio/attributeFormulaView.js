// The Passive Stat formula list: collapsible groups, one dense line per stat (base, a chip per
// term, rounding, and a "+" that adds a term), plus the group toggles the stat readout shares.
// Rule rows are never edited here; each edit hands the next row to the caller.
import {
    FormatStatFormula,
    FormulaOf,
    FormulaTermKeys,
    FormulaTerms,
    GroupRuleIds,
    ParseStatFormula,
    RangeEntries,
    ReplaceFormula,
    SetFormulaTerm,
    SuggestFormulaTokens,
    UnusedTermKeys,
} from './attributeFormulaRows.js';
import {
    BindColumnResizers,
    ColumnTemplate,
    EmptyColumnPrefs,
    VisibleColumns,
    WithColumnToggled,
    WithColumnWidth,
} from './kit/components/columnResizer.js';
import resizerConfig from './kit/components/columnResizer.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';
import { StorageKey } from './kit/storage.js';
import {
    BuildGroupMenu,
    BuildHeaderMenu,
} from './attributeFormulaMenus.js';
import {
    EmptyOrderPrefs,
    OrderGroupEntries,
    WithGroupMoved,
    WithStatMoved,
} from './attributeFormulaOrder.js';
import {
    GroupsWithRuleIds,
    StatLabels,
    StatShortLabels,
} from './attributeStatPresentation.js';
import {
    IsCustomStat,
    IsStatOn,
    IsSwitchable,
    SwitchModeOf,
} from './attributeStatSwitches.js';
import {
    derivedStatCatalog as CATALOG,
} from '../../../src/content/generated/derivedStatCatalog.js';
import { OpenDeployPopover } from './deployPopover.js';
import kitConfig from './workspace/config/kit.json' with { type: 'json' };
import { MakeReorderable } from './workspace/kit/reorder.js';
import { AttachCaretSuggest } from './kit/components/formulaSuggest.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import {
    DomEvent,
    InputType,
    KeyName,
} from './kit/dom.js';
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    SystemsText,
    SystemsTextGroup,
} from './kit/systemsText.js';
import {
    ButtonHtml,
    DetailsHtml,
    DivHtml,
    InputHtml,
    JoinHtml,
    MutedTextHtml,
    SelectHtml,
    SpanHtml,
    TextareaHtml,
} from './kit/components/index.js';
import { EscapeHtml } from './studioCore.js';
import { actionFormula as ACTION_FORMULA } from '../../../src/content/generated/actionFormula.js';

const ATTRIBUTE_DEFAULTS = systemsConfig.attributeDefaults;
const VIEW = ATTRIBUTE_DEFAULTS.formulaView;
const {
    classes: CLS,
    dataKeys: DATA,
    selectors: SELECTORS,
    actions: ACTIONS,
    pickerKinds: PICKER_KINDS,
    textNames: TEXT_NAMES,
} = VIEW;
const RESIZER = resizerConfig;
const BOUNDS = ATTRIBUTE_DEFAULTS.inputBounds;
const KEYS = ATTRIBUTE_DEFAULTS.derivedFieldKeys;
const ORDER = VIEW.order;

const openState = new Map();
let pendingFocus = null;
let activePicker = null;
let outsideBound = false;
let columnPrefs = null;
let orderPrefs = null;
let lastRender = null;
const orderBoundHosts = new WeakSet();

function viewText(name, tokens)
{
    return SystemsText([VIEW.textKey, name].join(VIEW.textPathJoin), tokens);
}

function scopeState(scope)
{
    if (!openState.has(scope))
    {
        openState.set(scope, new Map());
    }
    return openState.get(scope);
}

function isGroupOpen(scope, group)
{
    const remembered = scopeState(scope).get(group.id);
    return remembered ?? group.open;
}

function menuButtonHtml(action)
{
    return ButtonHtml({
        className: CLS.menuButton,
        variant: VIEW.buttonVariant,
        label: viewText(VIEW.menuText.glyph),
        title: viewText(VIEW.menuText.tip),
        data: { [DATA.action]: action },
    });
}

function groupSummaryHtml(label, count)
{
    return [
        SpanHtml({ content: EscapeHtml(label) }),
        MutedTextHtml({
            text: String(count),
            inline: true,
            className: CLS.groupCount,
        }),
        menuButtonHtml(ACTIONS.groupMenu),
    ];
}

/** The configured groups as collapsible sections; bodyHtml(ids) draws one group's rows. */
export function GroupedHtml({
    scope,
    table,
    ruleIds,
    bodyHtml,
})
{
    const groups = OrderGroupEntries(
        GroupRuleIds({
            ruleIds,
            groups: GroupsWithRuleIds({
                table,
                groups: VIEW.groups,
            }),
            otherGroup: VIEW.otherGroup,
        }),
        currentOrder(),
    );
    return JoinHtml(groups.map(group => DetailsHtml({
        className: CLS.group,
        data: {
            [DATA.scope]: scope,
            [DATA.group]: group.id,
        },
        open: isGroupOpen(scope, group),
        summary: groupSummaryHtml(SystemsText(group.labelKey), group.ruleIds.length),
        content: bodyHtml(group.ruleIds),
    })));
}

/** One collapsible section around any content, remembered by scope like a group. */
export function SectionHtml({
    scope,
    heading,
    content,
    actionsHtml = '',
})
{
    const group = {
        id: scope,
        open: true,
    };
    return DetailsHtml({
        className: CLS.group,
        data: {
            [DATA.scope]: scope,
            [DATA.group]: scope,
        },
        open: isGroupOpen(scope, group),
        summary: [
            SpanHtml({ content: EscapeHtml(heading) }),
            actionsHtml,
        ],
        content,
    });
}

function rememberToggle(event)
{
    const section = event.currentTarget;
    scopeState(section.dataset[DATA.scope]).set(section.dataset[DATA.group], section.open);
}

/** Remembers each section's open state for the session; call after the sections are drawn. */
export function BindGroupToggles(host, { onAddStat = null } = {})
{
    host.querySelectorAll(SELECTORS.group).forEach(section =>
    {
        section.addEventListener(DomEvent.Toggle, rememberToggle);
    });
    host.querySelectorAll(SELECTORS.groupMenu).forEach(button =>
    {
        button.addEventListener(
            DomEvent.Click,
            event => openGroupMenu(event, button, host, onAddStat),
        );
    });
}

function setGroupsOpen(host, isOpen, keep = null)
{
    host.querySelectorAll(SELECTORS.group).forEach(section =>
    {
        section.open = section === keep
            ? section.open
            : isOpen;
    });
}

function openGroupMenu(event, button, host, onAddStat)
{
    event.preventDefault();
    event.stopPropagation();
    const section = button.closest(SELECTORS.group);
    OpenDeployPopover(button, () => BuildGroupMenu({
        onCollapseOthers: () => setGroupsOpen(host, false, section),
        onExpandAll: () => setGroupsOpen(host, true),
        onAddStat: onAddStat
            ? () => onAddStat(section.dataset[DATA.group])
            : null,
    }), { alignRight: true });
}

function termLabel(key, context)
{
    return key === KEYS.perLevel
        ? viewText(TEXT_NAMES.perLevelUnit)
        : context.attributeById.get(key).shortLabel;
}

function termTip(key, weight, context)
{
    return key === KEYS.perLevel
        ? viewText(TEXT_NAMES.perLevelTip, { weight })
        : viewText(TEXT_NAMES.weightTip, {
            label: context.attributeById.get(key).label,
            weight,
        });
}

function chipHtml(statId, term, context)
{
    const target = {
        [DATA.stat]: statId,
        [DATA.key]: term.key,
    };
    const opName = term.key === KEYS.perLevel
        ? TEXT_NAMES.opPerLevel
        : TEXT_NAMES.opAttribute;
    return SpanHtml({
        className: CLS.chip,
        title: termTip(term.key, term.weight, context),
        content: [
            InputHtml({
                type: InputType.number,
                className: CLS.weight,
                step: BOUNDS.formulaWeightStep,
                min: BOUNDS.formulaWeightMin,
                value: term.weight,
                data: target,
            }),
            SpanHtml({
                className: CLS.op,
                content: EscapeHtml(viewText(opName)),
            }),
            ButtonHtml({
                className: CLS.unit,
                variant: VIEW.buttonVariant,
                label: termLabel(term.key, context),
                title: viewText(TEXT_NAMES.swapTip, { label: termLabel(term.key, context) }),
                data: {
                    ...target,
                    [DATA.action]: ACTIONS.swap,
                },
            }),
            ButtonHtml({
                className: CLS.remove,
                variant: VIEW.buttonVariant,
                label: viewText(TEXT_NAMES.removeGlyph),
                title: viewText(TEXT_NAMES.removeTip, { label: termLabel(term.key, context) }),
                data: {
                    ...target,
                    [DATA.action]: ACTIONS.remove,
                },
            }),
        ],
    });
}

function rangeNoteHtml(row)
{
    const entries = RangeEntries({
        row,
        rangeKeys: VIEW.rangeKeys,
    });
    const parts = entries.map(entry => viewText(TEXT_NAMES.rangeEntry, {
        label: SystemsText(VIEW.rangeLabelKeys[entry.key]),
        value: entry.value,
    }));
    return SpanHtml({
        className: CLS.range,
        content: EscapeHtml(parts.join(viewText(TEXT_NAMES.rangeJoin))),
    });
}

function roundSelectHtml(statId, row)
{
    const current = row.rounding || ATTRIBUTE_DEFAULTS.defaultRounding;
    return SelectHtml({
        className: CLS.round,
        title: viewText(TEXT_NAMES.roundTip),
        data: {
            [DATA.stat]: statId,
            [DATA.key]: KEYS.rounding,
        },
        options: ATTRIBUTE_DEFAULTS.roundingModes.map(mode => (
            {
                value: mode,
                label: mode,
                selected: current === mode,
            }
        )),
    });
}

function addTermHtml(statId)
{
    return ButtonHtml({
        className: CLS.add,
        variant: VIEW.buttonVariant,
        label: viewText(TEXT_NAMES.addGlyph),
        title: viewText(TEXT_NAMES.addTip),
        data: {
            [DATA.stat]: statId,
            [DATA.action]: ACTIONS.add,
        },
    });
}

function removeStatHtml(statId)
{
    if (!IsCustomStat(statId, CATALOG))
    {
        return [];
    }
    return ButtonHtml({
        className: CLS.trash,
        variant: VIEW.buttonVariant,
        label: viewText(TEXT_NAMES.trashGlyph),
        title: viewText(TEXT_NAMES.trashTip),
        data: {
            [DATA.stat]: statId,
            [DATA.action]: ACTIONS.removeStat,
        },
    });
}

function actionsHtml(statId, row)
{
    return SpanHtml({
        className: CLS.tail,
        content: [
            rangeNoteHtml(row),
            removeStatHtml(statId),
            ButtonHtml({
                className: CLS.copy,
                variant: VIEW.buttonVariant,
                label: viewText(TEXT_NAMES.copyGlyph),
                title: viewText(TEXT_NAMES.copyTip),
                data: {
                    [DATA.stat]: statId,
                    [DATA.action]: ACTIONS.copy,
                },
            }),
            SpanHtml({ className: CLS.picker }),
        ],
    });
}

// The formula is always an editable box: one clipped line at rest, the whole text on hover, and
// wrapped while it is being edited.
function pillHtml(statId, row, context)
{
    const formula = FormatStatFormula(row, context.vocab);
    return SpanHtml({
        className: CLS.pill,
        title: [formula, viewText(TEXT_NAMES.formulaTip)].join(VIEW.tipJoin),
        data: {
            [DATA.stat]: statId,
            [DATA.action]: ACTIONS.edit,
        },
        content: [
            TextareaHtml({
                className: CLS.formulaInput,
                rows: VIEW.formulaRows,
                value: formula,
            }),
            SpanHtml({ className: CLS.error }),
        ],
    });
}

function isCoreNoted(statId, context)
{
    return VIEW.coreNoteGroups.includes(context.table?.presentation?.[statId]?.group);
}

function statCellHtml(statId, context)
{
    const note = isCoreNoted(statId, context)
        ? SpanHtml({
            className: CLS.coreNote,
            title: viewText(TEXT_NAMES.coreNoteTip),
            content: EscapeHtml(viewText(TEXT_NAMES.coreNoteGlyph)),
        })
        : '';
    return SpanHtml({
        className: CLS.label,
        title: context.labels[statId] || statId,
        content: [
            EscapeHtml(context.shortLabels[statId] || statId),
            note,
        ],
    });
}

function isRowOn(statId, context)
{
    return IsStatOn({
        statId,
        table: context.table,
        featureSwitches: context.featureSwitches,
        catalog: CATALOG,
    });
}

function onControlHtml(statId, context)
{
    const mode = SwitchModeOf(statId, CATALOG);
    if (mode === CATALOG.disableModes.locked)
    {
        return SpanHtml({
            className: CLS.lock,
            title: viewText(TEXT_NAMES.lockTip),
            content: EscapeHtml(viewText(TEXT_NAMES.lockGlyph)),
        });
    }
    if (!IsSwitchable(mode))
    {
        return SpanHtml({
            className: CLS.lock,
            title: viewText(TEXT_NAMES.hiddenTip),
        });
    }
    const isOn = isRowOn(statId, context);
    const tipName = isOn
        ? TEXT_NAMES.onTip
        : TEXT_NAMES.offTip;
    return InputHtml({
        type: InputType.checkbox,
        className: CLS.onBox,
        checked: isOn,
        title: viewText(tipName, { label: context.shortLabels[statId] || statId }),
        data: {
            [DATA.stat]: statId,
            [DATA.action]: ACTIONS.toggle,
        },
    });
}

function onCellHtml(statId, context)
{
    return SpanHtml({
        className: CLS.on,
        content: onControlHtml(statId, context),
    });
}

function baseCellHtml(statId, row)
{
    return SpanHtml({
        className: CLS.cell,
        content: [
            SpanHtml({
                className: CLS.op,
                content: EscapeHtml(viewText(TEXT_NAMES.equals)),
            }),
            InputHtml({
                type: InputType.number,
                className: CLS.base,
                title: viewText(TEXT_NAMES.baseTip),
                step: BOUNDS.formulaIntStep,
                min: BOUNDS.formulaIntMin,
                value: row[KEYS.base] ?? 0,
                data: {
                    [DATA.stat]: statId,
                    [DATA.key]: KEYS.base,
                },
            }),
        ],
    });
}

function termsCellHtml(statId, row, context)
{
    const terms = FormulaTerms({
        row,
        termKeys: context.termKeys,
    });
    return SpanHtml({
        className: CLS.terms,
        content: [
            ...terms.map(term => chipHtml(statId, term, context)),
            addTermHtml(statId),
            SpanHtml({ className: CLS.picker }),
        ],
    });
}

function rowHtml(statId, context)
{
    const row = context.rules[statId] || VIEW.newRow;
    const cells = {
        stat: () => statCellHtml(statId, context),
        on: () => onCellHtml(statId, context),
        base: () => baseCellHtml(statId, row),
        terms: () => termsCellHtml(statId, row, context),
        round: () => roundSelectHtml(statId, row),
        formula: () => pillHtml(statId, row, context),
        actions: () => actionsHtml(statId, row),
    };
    return DivHtml({
        className: isRowOn(statId, context)
            ? CLS.row
            : [CLS.row, CLS.off].join(VIEW.classJoin),
        data: { [DATA.stat]: statId },
        content: VisibleColumns({
            columns: VIEW.columns,
            prefs: columnPrefs,
        }).map(column => cells[column.id]()),
    });
}

function headHtml()
{
    const visible = VisibleColumns({
        columns: VIEW.columns,
        prefs: columnPrefs,
    });
    // The head menu shares the row menus' column, so every ⋮ lines up.
    const cells = visible.map(column => SpanHtml({
        className: [CLS.cell, RESIZER.classes.cell].join(VIEW.classJoin),
        data: { [RESIZER.dataKeys.column]: column.id },
        content: column.id === VIEW.menuColumn
            ? SpanHtml({
                className: CLS.spacer,
                content: menuButtonHtml(ACTIONS.headMenu),
            })
            : [
                EscapeHtml(viewText(column.textName)),
                SpanHtml({
                    className: RESIZER.classes.divider,
                    data: { [RESIZER.dataKeys.divider]: column.id },
                }),
            ],
    }));
    return DivHtml({
        className: [CLS.row, CLS.head].join(VIEW.classJoin),
        content: cells,
    });
}

function dismissPicker(commit)
{
    if (!activePicker)
    {
        return;
    }
    const picker = activePicker;
    activePicker = null;
    picker.host.replaceChildren();
    picker.button.hidden = false;
    const targets = picker.picker.getValues();
    if (commit && picker.kind === PICKER_KINDS.copy && targets.length > 0)
    {
        picker.context.copyFormula(picker.statId, targets);
    }
}

function dismissPickerOutside(event)
{
    if (activePicker && !activePicker.host.contains(event.target))
    {
        dismissPicker(true);
    }
}

function bindOutsideOnce()
{
    if (outsideBound)
    {
        return;
    }
    outsideBound = true;
    document.addEventListener(DomEvent.PointerDown, dismissPickerOutside);
}

function openPicker({
    button,
    statId,
    kind,
    items,
    texts,
    config,
    context,
    onSelectionChange,
})
{
    dismissPicker(false);
    const picker = CreateSearchableDropdown({
        doc: document,
        items,
        texts,
        config,
        onSelectionChange,
    });
    const scope = button.closest(SELECTORS.terms) ?? button.parentElement;
    const host = scope.querySelector(SELECTORS.pickerHost);
    host.append(picker.node, picker.chips);
    button.hidden = true;
    activePicker = {
        host,
        button,
        picker,
        kind,
        statId,
        context,
    };
    bindOutsideOnce();
    picker.input.focus();
}

function openAddPicker(button, statId, context)
{
    const row = context.rules[statId] || VIEW.newRow;
    const items = UnusedTermKeys({
        row,
        termKeys: context.termKeys,
    }).map(key => (
        {
            id: key,
            label: termLabel(key, context),
        }
    ));
    openPicker({
        button,
        statId,
        kind: PICKER_KINDS.add,
        items,
        texts: SystemsTextGroup(VIEW.addTermTextKey),
        context,
        onSelectionChange: ([key]) => context.addTerm(statId, key),
    });
}

// Moves the term's weight to the stat picked, so MGT becomes AGI without retyping the weight.
function openSwapPicker(button, statId, context)
{
    const row = currentRow(statId, context);
    const fromKey = button.dataset[DATA.key];
    const items = UnusedTermKeys({
        row,
        termKeys: context.termKeys,
    }).map(key => (
        {
            id: key,
            label: termLabel(key, context),
        }
    ));
    openPicker({
        button,
        statId,
        kind: PICKER_KINDS.swap,
        items,
        texts: SystemsTextGroup(VIEW.addTermTextKey),
        context,
        onSelectionChange: ([toKey]) =>
        {
            const weight = FormulaOf(row, context.vocab).terms[fromKey] ?? 0;
            const cleared = SetFormulaTerm({
                row,
                key: fromKey,
                weight: 0,
                keepAtZero: VIEW.keepAtZero,
            });
            context.onEdit({
                [statId]: SetFormulaTerm({
                    row: cleared,
                    key: toKey,
                    weight,
                    keepAtZero: VIEW.keepAtZero,
                }),
            });
        },
    });
}

function openCopyPicker(button, statId, context)
{
    const items = Object.keys(context.labels)
        .filter(id => id !== statId && context.ruleIds.includes(id))
        .map(id => (
            {
                id,
                label: context.shortLabels[id] || id,
            }
        ));
    openPicker({
        button,
        statId,
        kind: PICKER_KINDS.copy,
        items,
        texts: SystemsTextGroup(VIEW.copyTextKey),
        config: systemsConfig.multiSelectDropdown,
        context,
        onSelectionChange: () => undefined,
    });
}

function nextControlRow(control, context)
{
    const row = context.rules[control.dataset[DATA.stat]] || VIEW.newRow;
    const key = control.dataset[DATA.key];
    if (key === KEYS.rounding)
    {
        return {
            ...row,
            [key]: control.value,
        };
    }
    return SetFormulaTerm({
        row,
        key,
        weight: Number(control.value) || 0,
        keepAtZero: VIEW.keepAtZero,
    });
}

/** The inline error text of a failed formula parse. */
export function FormulaErrorText(failure)
{
    return errorText(failure);
}

function errorText(failure)
{
    const path = [
        VIEW.textKey,
        TEXT_NAMES.errors,
        failure.errorCode,
    ].join(VIEW.textPathJoin);
    return SystemsText(path, { detail: failure.detail });
}

function currentRow(statId, context)
{
    return context.rules[statId] || VIEW.newRow;
}

function formulaReplacement(statId, parsed, context)
{
    return ReplaceFormula({
        row: currentRow(statId, context),
        formula: parsed,
        vocab: context.vocab,
        keepAtZero: VIEW.keepAtZero,
    });
}


function suggestionTip(item, statId, context)
{
    const { kinds } = context.vocab.suggest;
    const weights = FormulaOf(currentRow(statId, context), context.vocab).terms;
    const weight = weights[item.key] ?? 0;
    if (item.kind === kinds.round)
    {
        return viewText(TEXT_NAMES.suggestRoundTip, { word: item.key });
    }
    return item.kind === kinds.level
        ? viewText(TEXT_NAMES.suggestLevelTip, { weight })
        : viewText(TEXT_NAMES.suggestAttributeTip, {
            name: item.name,
            weight,
        });
}

function suggestionsFor(statId, context)
{
    return (text, caret, force) =>
    {
        const found = SuggestFormulaTokens(text, caret, context.vocab, force);
        return {
            ...found,
            items: found.items.map(item => (
                {
                    insert: item.insert,
                    label: item.label,
                    detail: item.name ?? context.vocab.syntax.empty,
                    title: suggestionTip(item, statId, context),
                }
            )),
        };
    };
}

function bindFormulaField(slot, statId, context)
{
    const input = slot.querySelector(SELECTORS.formulaField);
    const error = slot.querySelector(SELECTORS.formulaError);
    let checkTimer = null;
    const liveCheck = () =>
    {
        const parsed = ParseStatFormula(input.value, context.vocab);
        input.classList.toggle(CLS.invalid, !parsed.ok);
        error.textContent = parsed.ok
            ? context.vocab.syntax.empty
            : errorText(parsed);
    };
    const scheduleCheck = () =>
    {
        clearTimeout(checkTimer);
        checkTimer = setTimeout(liveCheck, VIEW.liveCheckMs);
    };
    const restore = () =>
    {
        clearTimeout(checkTimer);
        input.value = FormatStatFormula(currentRow(statId, context), context.vocab);
        input.classList.remove(CLS.invalid);
        error.textContent = context.vocab.syntax.empty;
    };
    const commit = keepOpenOnError =>
    {
        const parsed = ParseStatFormula(input.value, context.vocab);
        if (!parsed.ok && keepOpenOnError)
        {
            error.textContent = errorText(parsed);
            return;
        }
        const next = parsed.ok
            ? formulaReplacement(statId, parsed, context)
            : null;
        const changed = next && JSON.stringify(next) !== JSON.stringify(currentRow(statId, context));
        if (changed)
        {
            context.onEdit({ [statId]: next });
            return;
        }
        restore();
    };
    AttachCaretSuggest({
        input,
        host: slot,
        suggest: suggestionsFor(statId, context),
        onAccept: scheduleCheck,
    });
    input.addEventListener(DomEvent.Input, scheduleCheck);
    input.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Enter && !event.shiftKey)
        {
            event.preventDefault();
            commit(true);
        }
        if (event.key === KeyName.Escape)
        {
            restore();
            input.blur();
        }
    });
    input.addEventListener(DomEvent.Change, () => commit(false));
}

function bindPills(host, context)
{
    host.querySelectorAll(SELECTORS.pill).forEach(slot =>
    {
        bindFormulaField(slot, slot.dataset[DATA.stat], context);
    });
}

// Every chip takes the widest weight and label, so chips share one width and their parts line up.
function equalizeTermChips(host)
{
    Object.entries(SELECTORS.chipParts).forEach(([cssVar, selector]) =>
    {
        host.style.removeProperty(cssVar);
        const widths = [...host.querySelectorAll(selector)]
            .map(part => part.getBoundingClientRect().width);
        const widest = Math.ceil(Math.max(0, ...widths));
        if (widest > 0)
        {
            host.style.setProperty(cssVar, widest + RESIZER.pixelUnit);
        }
    });
}

function rowWidth(parts, gap)
{
    const widths = parts.map(part => part.getBoundingClientRect().width);
    return widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, parts.length - 1);
}

// The Terms column fits its longest row, and drags down to one chip and "+", where chips stack.
function fitTermsColumn(host)
{
    const column = VIEW.columns.find(entry => entry.fitVar);
    const cells = [...host.querySelectorAll(SELECTORS.terms)];
    const gapOf = cell => parseFloat(getComputedStyle(cell).columnGap) || 0;
    const widest = Math.ceil(Math.max(0, ...cells.map(cell => rowWidth(
        [...cell.querySelectorAll(SELECTORS.termParts)],
        gapOf(cell),
    ))));
    const chip = host.querySelector(SELECTORS.chip);
    const add = host.querySelector(SELECTORS.addTerm);
    if (!column || widest <= 0 || !chip || !add)
    {
        return;
    }
    const narrowest = Math.ceil(rowWidth([chip, add], gapOf(chip.parentElement)));
    host.style.setProperty(column.fitVar, widest + RESIZER.pixelUnit);
    host.style.setProperty(column.fitMinVar, narrowest + RESIZER.pixelUnit);
}

function bindRowEvents(host, context)
{
    host.querySelectorAll(SELECTORS.control).forEach(control =>
    {
        control.addEventListener(DomEvent.Change, () =>
        {
            const statId = control.dataset[DATA.stat];
            context.onEdit({ [statId]: nextControlRow(control, context) });
        });
    });
    host.querySelectorAll(SELECTORS.removeStat).forEach(button =>
    {
        button.addEventListener(DomEvent.Click, () =>
        {
            context.onRemoveStat(button.dataset[DATA.stat]);
        });
    });
    host.querySelectorAll(SELECTORS.toggle).forEach(box =>
    {
        box.addEventListener(DomEvent.Change, () =>
        {
            context.onToggle(box.dataset[DATA.stat], box.checked);
        });
    });
    host.querySelectorAll(SELECTORS.remove).forEach(button =>
    {
        button.addEventListener(DomEvent.Click, () =>
        {
            const statId = button.dataset[DATA.stat];
            context.onEdit({
                [statId]: SetFormulaTerm({
                    row: context.rules[statId],
                    key: button.dataset[DATA.key],
                    weight: 0,
                    keepAtZero: VIEW.keepAtZero,
                }),
            });
        });
    });
    const pickerOpeners = [
        [SELECTORS.add, openAddPicker],
        [SELECTORS.swap, openSwapPicker],
        [SELECTORS.copy, openCopyPicker],
    ];
    pickerOpeners.forEach(([selector, open]) =>
    {
        host.querySelectorAll(selector).forEach(button =>
        {
            button.addEventListener(DomEvent.Click, () =>
            {
                open(button, button.dataset[DATA.stat], context);
            });
        });
    });
    bindPills(host, context);
}

function formulaVocab(attributes, termKeys)
{
    return {
        attributes: attributes.map(attribute => (
            {
                id: attribute.id,
                label: attribute.shortLabel,
                name: attribute.label,
            }
        )),
        suggest: { kinds: VIEW.suggestKinds },
        perLevelKey: KEYS.perLevel,
        baseKey: KEYS.base,
        roundingKey: KEYS.rounding,
        defaultRounding: ATTRIBUTE_DEFAULTS.defaultRounding,
        termKeys,
        roundWords: ATTRIBUTE_DEFAULTS.roundingModes,
        errorCodes: ACTION_FORMULA.errorCodes,
        syntax: {
            ...ACTION_FORMULA.syntax,
            levelLabel: viewText(TEXT_NAMES.perLevelUnit),
        },
    };
}

/** The formula vocabulary (attributes, syntax, error codes) the stat formula text reads. */
export function FormulaVocabFor(attributes)
{
    const termKeys = FormulaTermKeys({
        attributeIds: attributes.map(attribute => attribute.id),
        perLevelKey: KEYS.perLevel,
    });
    return formulaVocab(attributes, termKeys);
}

function copiedRows(sourceId, targetIds, context)
{
    const formula = FormulaOf(currentRow(sourceId, context), context.vocab);
    return Object.fromEntries(targetIds.map(targetId => [
        targetId,
        formulaReplacement(targetId, formula, context),
    ]));
}

function bindHeadMenu(host, onAddStat)
{
    const button = host.querySelector(SELECTORS.headMenu);
    button.addEventListener(DomEvent.Click, () => OpenDeployPopover(button, () => BuildHeaderMenu({
        columns: VIEW.columns,
        isShown: column => !columnPrefs.hidden.includes(column.id),
        onToggle: column =>
        {
            columnPrefs = WithColumnToggled({
                prefs: columnPrefs,
                column,
            });
            saveColumnPrefs();
            RenderFormulaGroups(lastRender);
        },
        onExpandAll: () => setGroupsOpen(host, true),
        onCollapseAll: () => setGroupsOpen(host, false),
        onAddStat: () => onAddStat(VIEW.otherGroup.id),
        onReset: () =>
        {
            columnPrefs = EmptyColumnPrefs();
            saveColumnPrefs();
            RenderFormulaGroups(lastRender);
        },
    }), { alignRight: true }));
}

function currentOrder()
{
    orderPrefs ??= {
        ...EmptyOrderPrefs(),
        ...ReadStoredJson(StorageKey(ORDER.storageKey), EmptyOrderPrefs()),
    };
    return orderPrefs;
}

function saveOrder(next)
{
    orderPrefs = next;
    WriteStoredJson(StorageKey(ORDER.storageKey), next);
    RenderFormulaGroups(lastRender);
}

function idsOf(nodes, key)
{
    return [...nodes].map(node => node.dataset[key]);
}

// Groups are dragged by their heading, stats by their row; both orders are saved in this browser.
function bindOrderDrag(host)
{
    if (!orderBoundHosts.has(host))
    {
        orderBoundHosts.add(host);
        MakeReorderable(host, {
            itemSelector: ORDER.groupSelector,
            handle: ORDER.groupHandle,
            axis: kitConfig.reorder.verticalAxis,
            onMove: (from, to) => saveOrder(WithGroupMoved(
                currentOrder(),
                idsOf(host.querySelectorAll(ORDER.groupSelector), DATA.group),
                from,
                to,
            )),
        });
    }
    host.querySelectorAll(ORDER.listSelector).forEach(list => MakeReorderable(list, {
        itemSelector: ORDER.rowSelector,
        axis: kitConfig.reorder.verticalAxis,
        onMove: (from, to) => saveOrder(WithStatMoved(
            currentOrder(),
            list.closest(SELECTORS.group).dataset[DATA.group],
            idsOf(list.querySelectorAll(ORDER.rowSelector), DATA.stat),
            from,
            to,
        )),
    }));
}

function loadColumnPrefs()
{
    const stored = ReadStoredJson(StorageKey(VIEW.storageKey), EmptyColumnPrefs());
    columnPrefs = {
        ...EmptyColumnPrefs(),
        ...stored,
    };
}

function saveColumnPrefs()
{
    WriteStoredJson(StorageKey(VIEW.storageKey), columnPrefs);
}

function applyColumnTemplate(host)
{
    [false, true].forEach(narrow =>
    {
        const cssVar = narrow
            ? VIEW.cssVars.columnsNarrow
            : VIEW.cssVars.columns;
        host.style.setProperty(cssVar, ColumnTemplate({
            columns: VIEW.columns,
            prefs: columnPrefs,
            narrow,
            spacerTrack: VIEW.spacerTrack,
        }));
    });
}

function setColumnWidth(host, column, width)
{
    columnPrefs = WithColumnWidth({
        prefs: columnPrefs,
        column,
        width,
    });
    saveColumnPrefs();
    applyColumnTemplate(host);
}

/** The groups a stat can sit in: the configured groups, then the other group. */
export function FormulaGroupChoices()
{
    return [...VIEW.groups, VIEW.otherGroup];
}

/** Opens the group holding the stat and focuses its formula box, so a new stat is typed at once. */
export function FocusStatFormula(statId)
{
    const row = lastRender?.host.querySelector(
        SELECTORS.formulaRow.replace(SELECTORS.statToken, statId),
    );
    if (!row)
    {
        return;
    }
    row.closest(SELECTORS.group).open = true;
    row.querySelector(SELECTORS.formulaField)?.focus();
    row.scrollIntoView(VIEW.scrollOptions);
}

function applyPendingFocus(host)
{
    const wanted = pendingFocus;
    pendingFocus = null;
    const target = wanted && [...host.querySelectorAll(SELECTORS.weightInput)].find(input => (
        input.dataset[DATA.stat] === wanted.statId && input.dataset[DATA.key] === wanted.key
    ));
    target?.focus();
}

/**
 * Draws the grouped formula rows into host. table is the derived-stat table (rules and
 * presentation); rules is its rules map; featureSwitches are the feature switches the On
 * column reads, and onToggle(statId, isOn) receives a flip of one; onEdit({ statId: nextRow })
 * receives every change, one or several rows at a time. Adding a term from the "+" picks the default weight and focuses it.
 */
export function RenderFormulaGroups({
    host,
    table,
    rules,
    attributes,
    ruleIds,
    shownRuleIds = ruleIds,
    defaultWeight,
    featureSwitches,
    onEdit,
    onToggle,
    onAddStat,
    onRemoveStat,
})
{
    dismissPicker(false);
    lastRender = {
        host,
        table,
        rules,
        attributes,
        ruleIds,
        defaultWeight,
        featureSwitches,
        onEdit,
        onToggle,
        onAddStat,
        onRemoveStat,
    };
    const termKeys = FormulaTermKeys({
        attributeIds: attributes.map(attribute => attribute.id),
        perLevelKey: KEYS.perLevel,
    });
    const context = {
        table,
        featureSwitches,
        onToggle,
        onRemoveStat,
        rules,
        onEdit,
        ruleIds,
        termKeys,
        vocab: formulaVocab(attributes, termKeys),
        attributeById: new Map(attributes.map(attribute => [attribute.id, attribute])),
        labels: StatLabels(table),
        shortLabels: StatShortLabels(table),
        addTerm: (statId, key) =>
        {
            pendingFocus = {
                statId,
                key,
            };
            onEdit({
                [statId]: SetFormulaTerm({
                    row: rules[statId] || VIEW.newRow,
                    key,
                    weight: defaultWeight,
                    keepAtZero: VIEW.keepAtZero,
                }),
            });
        },
        copyFormula: (sourceId, targetIds) => onEdit(copiedRows(sourceId, targetIds, context)),
    };
    loadColumnPrefs();
    host.classList.add(CLS.host);
    applyColumnTemplate(host);
    host.innerHTML = JoinHtml([
        headHtml(),
        GroupedHtml({
            scope: VIEW.scopes.formula,
            table,
            ruleIds: shownRuleIds,
            bodyHtml: ids => DivHtml({
                className: CLS.list,
                content: ids.map(statId => rowHtml(statId, context)),
            }),
        }),
    ]);
    BindColumnResizers({
        header: host.querySelector(SELECTORS.head),
        columns: VIEW.columns,
        apply: (column, width) => setColumnWidth(host, column, width),
        guideHeight: () => host.getBoundingClientRect().height,
    });
    BindGroupToggles(host, { onAddStat });
    bindOrderDrag(host);
    bindHeadMenu(host, onAddStat);
    bindRowEvents(host, context);
    equalizeTermChips(host);
    fitTermsColumn(host);
    applyPendingFocus(host);
}
