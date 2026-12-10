// tools/score-studio/studio/kit/ruleBuilder.js — shared composable `WHEN -> IF -> LIMIT / ODDS -> DO`
// rule builder used across Attributes, Rewards, and other dynamic Studio systems.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { CreateSearchableDropdown } from './searchableDropdown.js';
import kitConfig from '../workspace/config/kit.json' with { type: 'json' };
import { MoveItem } from './listOrder.js';
import { MakeReorderable } from '../workspace/kit/reorder.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './dom.js';

const {
    fieldTypes,
    classes,
    sizes,
    defaults,
    flags,
    labels,
    selectors,
} = rbConfig;

function makeElement(
    doc,
    tag,
    className,
    text = '',
)
{
    const node = doc.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (text)
    {
        node.textContent = text;
    }
    return node;
}

function makeSelect(
    doc,
    options,
    value,
    onChange,
    ariaLabel,
)
{
    const select = makeElement(doc, DomTag.Select, classes.inlineInput);
    if (ariaLabel)
    {
        select.setAttribute(DomAttr.ariaLabel, ariaLabel);
    }
    for (const option of options)
    {
        const optNode = doc.createElement(DomTag.Option);
        optNode.value = option.id;
        optNode.textContent = option.label;
        optNode.selected = option.id === value;
        select.append(optNode);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
}

function makeNumber(
    doc,
    value,
    opts,
    onChange,
)
{
    const {
        min,
        max,
        step = defaults.step,
        placeholder = '',
        ariaLabel = '',
    } = opts;
    const input = makeElement(doc, DomTag.Input, classes.inlineInput);
    input.type = InputType.number;
    input.style.width = sizes.numberWidth;
    if (min !== undefined)
    {
        input.min = String(min);
    }
    if (max !== undefined)
    {
        input.max = String(max);
    }
    input.step = String(step);
    input.placeholder = placeholder;
    if (ariaLabel)
    {
        input.setAttribute(DomAttr.ariaLabel, ariaLabel);
    }
    if (Number.isFinite(value))
    {
        input.value = String(value);
    }
    input.addEventListener(DomEvent.Change, () =>
    {
        if (input.value === '')
        {
            onChange(undefined);
            return;
        }
        const parsed = Number(input.value);
        onChange(Number.isFinite(parsed) ? parsed : undefined);
    });
    return input;
}

function makeSearchPicker(
    doc,
    items,
    selectedId,
    placeholder,
    onPick,
)
{
    const dropdown = CreateSearchableDropdown({
        doc,
        items,
        initialIds: selectedId ? [selectedId] : [],
        texts: { searchPlaceholder: placeholder },
        config: {
            behavior: {
                multiSelect: flags.no,
                showChips: flags.no,
                showSelectAll: flags.no,
            },
        },
        onSelectionChange: ids =>
        {
            const picked = ids[defaults.zero] || '';
            onPick(picked);
        },
    });
    dropdown.node.style.minWidth = sizes.pickerMinWidth;
    return dropdown.node;
}

function primaryActionOf(ruleEntry)
{
    return Array.isArray(ruleEntry.do)
        ? (ruleEntry.do[defaults.zero] || {})
        : (ruleEntry.do || {});
}

function buildRuleHead({
    doc,
    rule,
    index,
    mutate,
    schema,
})
{
    const tools = schema.ruleTools;
    const head = makeElement(doc, DomTag.Div, classes.cardHead);
    const defaultTitle = `${labels.rulePrefix}${index + defaults.one}`;
    const titleInput = makeElement(doc, DomTag.Input, classes.inlineInput);
    titleInput.type = InputType.text;
    titleInput.value = rule.name || defaultTitle;
    titleInput.style.flex = sizes.titleFlex;
    titleInput.addEventListener(DomEvent.Change, () =>
    {
        mutate(draft =>
        {
            draft[index].name = titleInput.value.trim() || defaultTitle;
        });
    });

    const enabledWrap = makeElement(doc, DomTag.Label, classes.checkLabel);
    const enabledBox = doc.createElement(DomTag.Input);
    enabledBox.type = InputType.checkbox;
    enabledBox.checked = rule.enabled !== flags.no;
    enabledBox.addEventListener(DomEvent.Change, () =>
    {
        mutate(draft =>
        {
            draft[index].enabled = enabledBox.checked;
        });
    });
    const enabledLabel = makeElement(
        doc,
        DomTag.Span,
        '',
        labels.enabled,
    );
    enabledWrap.append(enabledBox, enabledLabel);

    const rowActions = {
        copy: {
            label: labels.copy,
            run: () => mutate(draft => copyRuleAt(draft, index)),
        },
        remove: {
            label: labels.remove,
            run: () => mutate(draft => draft.splice(index, defaults.one)),
        },
    };
    head.append(titleInput, enabledWrap);
    if (tools)
    {
        head.append(buildRuleTools({
            doc,
            rule,
            tools,
            rowActions,
        }));
        return head;
    }
    head.append(...Object.values(rowActions).map(action => actionButton(doc, action)));
    return head;
}

function copyRuleAt(draft, index)
{
    const copy = structuredClone(draft[index]);
    copy.id = `${copy.id || labels.ruleFallbackId}_${Date.now()}`;
    copy.name = `${copy.name || labels.ruleFallbackName}${labels.copySuffix}`;
    draft.splice(index + defaults.one, defaults.zero, copy);
}

function actionButton(doc, action)
{
    const button = makeElement(doc, DomTag.Button, classes.btn, action.label);
    button.type = InputType.button;
    button.addEventListener(DomEvent.Click, action.run);
    return button;
}

// The tools are html the page supplies; their clicks go back to the page with the rule's actions.
function buildRuleTools({
    doc,
    rule,
    tools,
    rowActions,
})
{
    const holder = makeElement(doc, DomTag.Span, classes.tools);
    holder.innerHTML = tools.html(rule);
    holder.addEventListener(DomEvent.Click, event => tools.onClick(event, {
        rule,
        rowActions,
    }));
    return holder;
}

function buildIfClause({
    doc,
    rule,
    index,
    schema,
    mutate,
})
{
    const ifRow = makeElement(doc, DomTag.Div, classes.clauseRow);
    ifRow.append(makeElement(
        doc,
        DomTag.Span,
        classes.pillIf,
        labels.if,
    ));
    for (const condField of schema.ifFields || [])
    {
        const currentVal = rule.if?.[condField.key];
        ifRow.append(makeElement(
            doc,
            DomTag.Span,
            classes.muted,
            condField.label,
        ));
        if (condField.type === fieldTypes.select)
        {
            const options = [
                { id: '', label: labels.any },
                ...(condField.options || []),
            ];
            ifRow.append(makeSelect(
                doc,
                options,
                currentVal || '',
                val => mutate(draft =>
                {
                    draft[index].if ||= {};
                    if (val)
                    {
                        draft[index].if[condField.key] = val;
                    }
                    else
                    {
                        delete draft[index].if[condField.key];
                    }
                }),
                condField.label,
            ));
        }
        else if (condField.type === fieldTypes.number)
        {
            ifRow.append(makeNumber(
                doc,
                currentVal,
                {
                    min: condField.min,
                    max: condField.max,
                    placeholder: labels.any,
                    ariaLabel: condField.label,
                },
                val => mutate(draft =>
                {
                    draft[index].if ||= {};
                    if (val === undefined)
                    {
                        delete draft[index].if[condField.key];
                    }
                    else
                    {
                        draft[index].if[condField.key] = val;
                    }
                }),
            ));
        }
        else
        {
            const textInput = makeElement(doc, DomTag.Input, classes.inlineInput);
            textInput.type = InputType.text;
            textInput.placeholder = condField.placeholder || labels.any;
            textInput.style.width = sizes.textWidth;
            textInput.value = currentVal || '';
            textInput.addEventListener(DomEvent.Change, () => mutate(draft =>
            {
                draft[index].if ||= {};
                const trimmed = textInput.value.trim();
                if (trimmed)
                {
                    draft[index].if[condField.key] = trimmed;
                }
                else
                {
                    delete draft[index].if[condField.key];
                }
            }));
            ifRow.append(textInput);
        }
    }
    return ifRow;
}

function buildLimitClause({
    doc,
    rule,
    index,
    schema,
    mutate,
})
{
    const limitRow = makeElement(doc, DomTag.Div, classes.clauseRow);
    limitRow.append(makeElement(
        doc,
        DomTag.Span,
        classes.pillLimit,
        labels.limit,
    ));
    limitRow.append(makeElement(
        doc,
        DomTag.Span,
        classes.muted,
        labels.chance,
    ));
    limitRow.append(makeNumber(
        doc,
        rule.odds?.chancePct ?? defaults.chanceDefault,
        {
            min: defaults.chanceMin,
            max: defaults.chanceMax,
            step: defaults.step,
            ariaLabel: labels.chanceAria,
        },
        val => mutate(draft =>
        {
            draft[index].odds ||= {};
            draft[index].odds.chancePct = val ?? defaults.chanceDefault;
        }),
    ));
    for (const limField of schema.limitFields || [])
    {
        limitRow.append(makeElement(
            doc,
            DomTag.Span,
            classes.muted,
            limField.label,
        ));
        limitRow.append(makeNumber(
            doc,
            rule.limit?.[limField.key],
            {
                min: limField.min ?? defaults.limitMin,
                max: limField.max ?? defaults.limitMax,
                placeholder: labels.inf,
                ariaLabel: limField.label,
            },
            val => mutate(draft =>
            {
                draft[index].limit ||= {};
                if (val === undefined)
                {
                    delete draft[index].limit[limField.key];
                }
                else
                {
                    draft[index].limit[limField.key] = val;
                }
            }),
        ));
    }
    return limitRow;
}

function buildDoClause({
    doc,
    rule,
    index,
    schema,
    mutate,
})
{
    const doRow = makeElement(doc, DomTag.Div, classes.clauseRow);
    doRow.append(makeElement(
        doc,
        DomTag.Span,
        classes.pillDo,
        schema.doLabel || labels.do,
    ));
    const action = primaryActionOf(rule);
    const updateActionField = (key, value) => mutate(draft =>
    {
        const nextAction = primaryActionOf(draft[index]);
        nextAction[key] = value;
        draft[index].do = [nextAction];
    });
    doRow.append(makeSearchPicker(
        doc,
        schema.doOptions,
        action.op || schema.doOptions[defaults.zero]?.id || '',
        labels.actionPlaceholder,
        picked => updateActionField('op', picked),
    ));
    for (const actField of schema.doFields || [])
    {
        doRow.append(makeElement(
            doc,
            DomTag.Span,
            classes.muted,
            actField.label,
        ));
        if (actField.type === fieldTypes.boolean)
        {
            const box = doc.createElement(DomTag.Input);
            box.type = InputType.checkbox;
            box.checked = action[actField.key] ?? actField.defaultValue ?? flags.no;
            box.addEventListener(
                DomEvent.Change,
                () => updateActionField(actField.key, box.checked),
            );
            doRow.append(box);
        }
        else if (actField.type === fieldTypes.select)
        {
            doRow.append(makeSelect(
                doc,
                actField.options || [],
                action[actField.key] ?? actField.defaultValue ?? '',
                val => updateActionField(actField.key, val),
                actField.label,
            ));
        }
        else if (actField.type === fieldTypes.number)
        {
            doRow.append(makeNumber(
                doc,
                action[actField.key] ?? actField.defaultValue,
                {
                    min: actField.min,
                    max: actField.max,
                    step: actField.step ?? defaults.step,
                    ariaLabel: actField.label,
                },
                val => updateActionField(
                    actField.key,
                    val ?? actField.defaultValue ?? defaults.actionFallback,
                ),
            ));
        }
        else
        {
            const input = makeElement(doc, DomTag.Input, classes.inlineInput);
            input.type = InputType.text;
            input.style.width = sizes.textWidth;
            input.value = action[actField.key] ?? '';
            input.placeholder = actField.placeholder || '';
            input.addEventListener(
                DomEvent.Change,
                () => updateActionField(actField.key, input.value.trim()),
            );
            doRow.append(input);
        }
    }
    return doRow;
}

/**
 * Renders a list of composable `WHEN -> IF -> LIMIT / ODDS -> DO` rules with add/delete/toggle.
 */
function buildRuleCard({
    doc,
    rule,
    index,
    schema,
    mutate,
})
{
    const card = makeElement(doc, DomTag.Div, classes.card);
    card.setAttribute(rbConfig.ruleIdAttribute, rule.id ?? '');
    const whenRow = makeElement(doc, DomTag.Div, classes.clauseRow);
    whenRow.append(makeElement(
        doc,
        DomTag.Span,
        classes.pillWhen,
        labels.when,
    ));
    whenRow.append(makeSearchPicker(
        doc,
        schema.whenOptions,
        rule.when || schema.whenOptions[defaults.zero]?.id || '',
        labels.triggerPlaceholder,
        picked => mutate(draft =>
        {
            draft[index].when = picked;
        }),
    ));
    const clauseCtx = {
        doc,
        rule,
        index,
        schema,
        mutate,
    };
    card.append(
        buildRuleHead(clauseCtx),
        whenRow,
        buildIfClause(clauseCtx),
        buildLimitClause(clauseCtx),
        buildDoClause(clauseCtx),
    );
    return card;
}

/**
 * Draws the rules into container. Returns { Append(rule) }, which adds one more rule's card at the
 * end and leaves the cards already drawn alone.
 */
export function RenderRuleBuilder({
    doc,
    container,
    rules,
    schema,
    onChange,
})
{
    container.replaceChildren();
    const list = makeElement(doc, DomTag.Div, classes.list);
    const safeRules = Array.isArray(rules) ? rules : [];

    const mutate = updater =>
    {
        const next = structuredClone(safeRules);
        updater(next);
        onChange(next);
    };

    safeRules.forEach((rule, index) =>
    {
        list.append(buildRuleCard({
            doc,
            rule,
            index,
            schema,
            mutate,
        }));
    });

    MakeReorderable(list, {
        itemSelector: selectors.card,
        axis: kitConfig.reorder.verticalAxis,
        onMove: (from, to) => onChange(structuredClone(MoveItem(safeRules, from, to))),
    });

    const empty = schema.hideFooter && !safeRules.length
        ? makeElement(doc, DomTag.Div, classes.muted, schema.emptyText)
        : null;
    const handle = {
        Append: (rule) =>
        {
            safeRules.push(structuredClone(rule));
            empty?.remove();
            const card = buildRuleCard({
                doc,
                rule,
                index: safeRules.length - defaults.one,
                schema,
                mutate,
            });
            list.append(card);
            return card;
        },
    };
    if (schema.hideFooter)
    {
        container.append(...[list, empty].filter(Boolean));
        return handle;
    }
    const footer = makeElement(doc, DomTag.Div, classes.footer);
    const addBtn = makeElement(
        doc,
        DomTag.Button,
        classes.btnPrimary,
        schema.addLabel || labels.addRule,
    );
    addBtn.type = InputType.button;
    addBtn.addEventListener(DomEvent.Click, () =>
    {
        mutate(draft =>
        {
            draft.push(structuredClone(schema.defaultRule()));
        });
    });
    footer.append(addBtn);
    for (const preset of schema.presets || [])
    {
        const presetBtn = makeElement(
            doc,
            DomTag.Button,
            classes.btn,
            preset.label,
        );
        presetBtn.type = InputType.button;
        presetBtn.addEventListener(DomEvent.Click, () =>
        {
            mutate(draft =>
            {
                draft.push(structuredClone(preset.rule()));
            });
        });
        footer.append(presetBtn);
    }

    container.append(list, footer);
    return handle;
}
