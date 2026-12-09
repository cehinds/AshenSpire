// The Passive Stat formula list: collapsible groups, one dense line per stat (base, a chip per
// term, rounding, and a "+" that adds a term), plus the group toggles the stat readout shares.
// Rule rows are never edited here; each edit hands the next row to the caller.
import {
    FormulaTermKeys,
    FormulaTerms,
    GroupRuleIds,
    RangeEntries,
    SetFormulaTerm,
    UnusedTermKeys,
} from './attributeFormulaRows.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import {
    DomEvent,
    InputType,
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
} from './kit/components/index.js';
import { EscapeHtml } from './studioCore.js';

const ATTRIBUTE_DEFAULTS = systemsConfig.attributeDefaults;
const VIEW = ATTRIBUTE_DEFAULTS.formulaView;
const {
    classes: CLS,
    dataKeys: DATA,
    selectors: SELECTORS,
    actions: ACTIONS,
    textNames: TEXT_NAMES,
} = VIEW;
const BOUNDS = ATTRIBUTE_DEFAULTS.inputBounds;
const KEYS = ATTRIBUTE_DEFAULTS.derivedFieldKeys;
const GOVERNS = ATTRIBUTE_DEFAULTS.governs;

const openState = new Map();
let pendingFocus = null;
let activePicker = null;
let outsideBound = false;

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

function groupSummaryHtml(label, count)
{
    return [
        SpanHtml({ content: EscapeHtml(label) }),
        MutedTextHtml({
            text: String(count),
            inline: true,
            className: CLS.groupCount,
        }),
    ];
}

/** The configured groups as collapsible sections; bodyHtml(ids) draws one group's rows. */
export function GroupedHtml({
    scope,
    ruleIds,
    bodyHtml,
})
{
    const groups = GroupRuleIds({
        ruleIds,
        groups: VIEW.groups,
        otherGroup: VIEW.otherGroup,
    });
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
        summary: SpanHtml({ content: EscapeHtml(heading) }),
        content,
    });
}

function rememberToggle(event)
{
    const section = event.currentTarget;
    scopeState(section.dataset[DATA.scope]).set(section.dataset[DATA.group], section.open);
}

/** Remembers each section's open state for the session; call after the sections are drawn. */
export function BindGroupToggles(host)
{
    host.querySelectorAll(SELECTORS.group).forEach(section =>
    {
        section.addEventListener(DomEvent.Toggle, rememberToggle);
    });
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
            SpanHtml({
                className: CLS.unit,
                content: EscapeHtml(termLabel(term.key, context)),
            }),
            ButtonHtml({
                className: CLS.remove,
                variant: VIEW.buttonVariant,
                label: viewText(TEXT_NAMES.removeGlyph),
                title: viewText(TEXT_NAMES.removeTip),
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

function tailHtml(statId, row, context)
{
    return SpanHtml({
        className: CLS.tail,
        content: [
            rangeNoteHtml(row),
            roundSelectHtml(statId, row),
            ButtonHtml({
                className: CLS.add,
                variant: VIEW.buttonVariant,
                label: viewText(TEXT_NAMES.addGlyph),
                title: viewText(TEXT_NAMES.addTip),
                data: {
                    [DATA.stat]: statId,
                    [DATA.action]: ACTIONS.add,
                },
            }),
            SpanHtml({ className: CLS.picker }),
        ],
    });
}

function rowHtml(statId, context)
{
    const row = context.rules[statId] || VIEW.newRow;
    const terms = FormulaTerms({
        row,
        termKeys: context.termKeys,
    });
    return DivHtml({
        className: CLS.row,
        data: { [DATA.stat]: statId },
        content: [
            SpanHtml({
                className: CLS.label,
                title: context.labels[statId] || statId,
                content: EscapeHtml(context.shortLabels[statId] || statId),
            }),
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
            SpanHtml({
                className: CLS.terms,
                content: terms.map(term => chipHtml(statId, term, context)),
            }),
            tailHtml(statId, row, context),
        ],
    });
}

function cancelPicker()
{
    if (!activePicker)
    {
        return;
    }
    activePicker.host.replaceChildren();
    activePicker.button.hidden = false;
    activePicker = null;
}

function cancelPickerOutside(event)
{
    if (activePicker && !activePicker.host.contains(event.target))
    {
        cancelPicker();
    }
}

function bindOutsideOnce()
{
    if (outsideBound)
    {
        return;
    }
    outsideBound = true;
    document.addEventListener(DomEvent.PointerDown, cancelPickerOutside);
}

function openAddPicker(button, statId, context)
{
    cancelPicker();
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
    const picker = CreateSearchableDropdown({
        doc: document,
        items,
        texts: SystemsTextGroup(VIEW.addTermTextKey),
        onSelectionChange: ([key]) => context.addTerm(statId, key),
    });
    const host = button.parentElement.querySelector(SELECTORS.pickerHost);
    host.append(picker.node);
    button.hidden = true;
    activePicker = {
        host,
        button,
    };
    bindOutsideOnce();
    picker.input.focus();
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

function bindRowEvents(host, context)
{
    host.querySelectorAll(SELECTORS.control).forEach(control =>
    {
        control.addEventListener(DomEvent.Change, () =>
        {
            context.onEdit(control.dataset[DATA.stat], nextControlRow(control, context));
        });
    });
    host.querySelectorAll(SELECTORS.remove).forEach(button =>
    {
        button.addEventListener(DomEvent.Click, () =>
        {
            const statId = button.dataset[DATA.stat];
            context.onEdit(statId, SetFormulaTerm({
                row: context.rules[statId],
                key: button.dataset[DATA.key],
                weight: 0,
                keepAtZero: VIEW.keepAtZero,
            }));
        });
    });
    host.querySelectorAll(SELECTORS.add).forEach(button =>
    {
        button.addEventListener(DomEvent.Click, () =>
        {
            openAddPicker(button, button.dataset[DATA.stat], context);
        });
    });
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
 * Draws the grouped formula rows into host. rules is the rules map; onEdit(statId, nextRow)
 * receives every change. Adding a term from the "+" picks the default weight and focuses it.
 */
export function RenderFormulaGroups({
    host,
    rules,
    attributes,
    ruleIds,
    defaultWeight,
    onEdit,
})
{
    cancelPicker();
    const context = {
        rules,
        onEdit,
        attributeById: new Map(attributes.map(attribute => [attribute.id, attribute])),
        termKeys: FormulaTermKeys({
            attributeIds: attributes.map(attribute => attribute.id),
            perLevelKey: KEYS.perLevel,
        }),
        labels: SystemsTextGroup(GOVERNS.statLabelKey),
        shortLabels: SystemsTextGroup(GOVERNS.shortLabelKey),
        addTerm: (statId, key) =>
        {
            pendingFocus = {
                statId,
                key,
            };
            onEdit(statId, SetFormulaTerm({
                row: rules[statId] || VIEW.newRow,
                key,
                weight: defaultWeight,
                keepAtZero: VIEW.keepAtZero,
            }));
        },
    };
    host.innerHTML = GroupedHtml({
        scope: VIEW.scopes.formula,
        ruleIds,
        bodyHtml: ids => DivHtml({
            className: CLS.list,
            content: ids.map(statId => rowHtml(statId, context)),
        }),
    });
    BindGroupToggles(host);
    bindRowEvents(host, context);
    applyPendingFocus(host);
}
