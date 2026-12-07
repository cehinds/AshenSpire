// tools/score-studio/studio/kit/ruleBuilder.js — shared composable `WHEN -> IF -> LIMIT / ODDS -> DO`
// rule builder used across Attributes, Rewards, and other dynamic Studio systems.
import { CreateSearchableDropdown } from './searchableDropdown.js';

function makeElement(doc, tag, className, text = '')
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

function makeSelect(doc, options, value, onChange, ariaLabel)
{
    const select = makeElement(doc, 'select', 'rb-inline-input');
    if (ariaLabel)
    {
        select.setAttribute('aria-label', ariaLabel);
    }
    for (const option of options)
    {
        const optNode = doc.createElement('option');
        optNode.value = option.id;
        optNode.textContent = option.label;
        optNode.selected = option.id === value;
        select.append(optNode);
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

function makeNumber(doc, value, { min, max, step = 1, placeholder = '', ariaLabel = '' }, onChange)
{
    const input = makeElement(doc, 'input', 'rb-inline-input');
    input.type = 'number';
    input.style.width = '68px';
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
        input.setAttribute('aria-label', ariaLabel);
    }
    if (Number.isFinite(value))
    {
        input.value = String(value);
    }
    input.addEventListener('change', () =>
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

function makeSearchPicker(doc, items, selectedId, placeholder, onPick)
{
    const dropdown = CreateSearchableDropdown({
        doc,
        items,
        initialIds: selectedId ? [selectedId] : [],
        texts: { searchPlaceholder: placeholder },
        config: {
            behavior: {
                multiSelect: false,
                showChips: false,
                showSelectAll: false,
            },
        },
        onSelectionChange: ids =>
        {
            const picked = ids[0] || '';
            onPick(picked);
        },
    });
    dropdown.node.style.minWidth = '155px';
    return dropdown.node;
}

/**
 * Renders a list of composable `WHEN -> IF -> LIMIT / ODDS -> DO` rules with add/delete/toggle/reorder.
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
    const list = makeElement(doc, 'div', 'rb-list');
    const safeRules = Array.isArray(rules) ? rules : [];

    const mutate = updater =>
    {
        const next = structuredClone(safeRules);
        updater(next);
        onChange(next);
    };

    safeRules.forEach((rule, index) =>
    {
        const card = makeElement(doc, 'div', 'rb-card');
        const head = makeElement(doc, 'div', 'rb-card-head');

        const titleInput = makeElement(doc, 'input', 'rb-inline-input');
        titleInput.type = 'text';
        titleInput.value = rule.name || `Rule ${index + 1}`;
        titleInput.style.flex = '1';
        titleInput.addEventListener('change', () =>
        {
            mutate(draft => { draft[index].name = titleInput.value.trim() || `Rule ${index + 1}`; });
        });

        const enabledWrap = makeElement(doc, 'label', 'studio-check');
        const enabledBox = doc.createElement('input');
        enabledBox.type = 'checkbox';
        enabledBox.checked = rule.enabled !== false;
        enabledBox.addEventListener('change', () =>
        {
            mutate(draft => { draft[index].enabled = enabledBox.checked; });
        });
        enabledWrap.append(enabledBox, makeElement(doc, 'span', '', 'On'));

        const dupBtn = makeElement(doc, 'button', 's-btn s-btn-sm', 'Copy');
        dupBtn.type = 'button';
        dupBtn.addEventListener('click', () =>
        {
            mutate(draft =>
            {
                const copy = structuredClone(draft[index]);
                copy.id = `${copy.id || 'rule'}_${Date.now()}`;
                copy.name = `${copy.name || 'Rule'} Copy`;
                draft.splice(index + 1, 0, copy);
            });
        });

        const delBtn = makeElement(doc, 'button', 's-btn s-btn-sm', 'Remove');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () =>
        {
            mutate(draft => { draft.splice(index, 1); });
        });

        head.append(titleInput, enabledWrap, dupBtn, delBtn);
        card.append(head);

        // WHEN clause
        const whenRow = makeElement(doc, 'div', 'rb-clause-row');
        whenRow.append(makeElement(doc, 'span', 'rb-pill is-when', 'WHEN'));
        whenRow.append(makeSearchPicker(
            doc,
            schema.whenOptions,
            rule.when || schema.whenOptions[0]?.id || '',
            'Trigger event...',
            picked => mutate(draft => { draft[index].when = picked; }),
        ));
        card.append(whenRow);

        // IF clause
        const ifRow = makeElement(doc, 'div', 'rb-clause-row');
        ifRow.append(makeElement(doc, 'span', 'rb-pill is-if', 'IF'));
        for (const condField of schema.ifFields || [])
        {
            const currentVal = rule.if?.[condField.key];
            ifRow.append(makeElement(doc, 'span', 'studio-muted', condField.label));
            if (condField.type === 'select')
            {
                ifRow.append(makeSelect(
                    doc,
                    [{ id: '', label: 'Any' }, ...(condField.options || [])],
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
            else if (condField.type === 'number')
            {
                ifRow.append(makeNumber(
                    doc,
                    currentVal,
                    { min: condField.min, max: condField.max, placeholder: 'Any', ariaLabel: condField.label },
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
                const textInput = makeElement(doc, 'input', 'rb-inline-input');
                textInput.type = 'text';
                textInput.placeholder = condField.placeholder || 'Any';
                textInput.style.width = '110px';
                textInput.value = currentVal || '';
                textInput.addEventListener('change', () => mutate(draft =>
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
        card.append(ifRow);

        // LIMIT / ODDS clause
        const limitRow = makeElement(doc, 'div', 'rb-clause-row');
        limitRow.append(makeElement(doc, 'span', 'rb-pill is-limit', 'LIMIT / ODDS'));
        limitRow.append(makeElement(doc, 'span', 'studio-muted', 'Chance %'));
        limitRow.append(makeNumber(
            doc,
            rule.odds?.chancePct ?? 100,
            { min: 0, max: 100, step: 1, ariaLabel: 'Chance percent' },
            val => mutate(draft =>
            {
                draft[index].odds ||= {};
                draft[index].odds.chancePct = val ?? 100;
            }),
        ));
        for (const limField of schema.limitFields || [])
        {
            limitRow.append(makeElement(doc, 'span', 'studio-muted', limField.label));
            limitRow.append(makeNumber(
                doc,
                rule.limit?.[limField.key],
                { min: limField.min ?? 0, max: limField.max ?? 999, placeholder: 'Inf', ariaLabel: limField.label },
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
        card.append(limitRow);

        // DO clause
        const doRow = makeElement(doc, 'div', 'rb-clause-row');
        doRow.append(makeElement(doc, 'span', 'rb-pill is-do', schema.doLabel || 'DO'));
        const action = Array.isArray(rule.do) ? (rule.do[0] || {}) : (rule.do || {});
        doRow.append(makeSearchPicker(
            doc,
            schema.doOptions,
            action.op || schema.doOptions[0]?.id || '',
            'Action...',
            picked => mutate(draft =>
            {
                const nextAction = Array.isArray(draft[index].do) ? (draft[index].do[0] || {}) : (draft[index].do || {});
                nextAction.op = picked;
                draft[index].do = [nextAction];
            }),
        ));
        for (const actField of schema.doFields || [])
        {
            doRow.append(makeElement(doc, 'span', 'studio-muted', actField.label));
            if (actField.type === 'boolean')
            {
                const box = doc.createElement('input');
                box.type = 'checkbox';
                box.checked = action[actField.key] ?? actField.defaultValue ?? false;
                box.addEventListener('change', () => mutate(draft =>
                {
                    const nextAction = Array.isArray(draft[index].do) ? (draft[index].do[0] || {}) : (draft[index].do || {});
                    nextAction[actField.key] = box.checked;
                    draft[index].do = [nextAction];
                }));
                doRow.append(box);
            }
            else if (actField.type === 'select')
            {
                doRow.append(makeSelect(
                    doc,
                    actField.options || [],
                    action[actField.key] ?? actField.defaultValue ?? '',
                    val => mutate(draft =>
                    {
                        const nextAction = Array.isArray(draft[index].do) ? (draft[index].do[0] || {}) : (draft[index].do || {});
                        nextAction[actField.key] = val;
                        draft[index].do = [nextAction];
                    }),
                    actField.label,
                ));
            }
            else if (actField.type === 'number')
            {
                doRow.append(makeNumber(
                    doc,
                    action[actField.key] ?? actField.defaultValue,
                    { min: actField.min, max: actField.max, step: actField.step ?? 1, ariaLabel: actField.label },
                    val => mutate(draft =>
                    {
                        const nextAction = Array.isArray(draft[index].do) ? (draft[index].do[0] || {}) : (draft[index].do || {});
                        nextAction[actField.key] = val ?? actField.defaultValue ?? 0;
                        draft[index].do = [nextAction];
                    }),
                ));
            }
            else
            {
                const input = makeElement(doc, 'input', 'rb-inline-input');
                input.type = 'text';
                input.style.width = '110px';
                input.value = action[actField.key] ?? '';
                input.placeholder = actField.placeholder || '';
                input.addEventListener('change', () => mutate(draft =>
                {
                    const nextAction = Array.isArray(draft[index].do) ? (draft[index].do[0] || {}) : (draft[index].do || {});
                    nextAction[actField.key] = input.value.trim();
                    draft[index].do = [nextAction];
                }));
                doRow.append(input);
            }
        }
        card.append(doRow);
        list.append(card);
    });

    const footer = makeElement(doc, 'div', 'sys-toolbar-group');
    const addBtn = makeElement(doc, 'button', 's-btn s-btn-sm s-btn-primary', schema.addLabel || '+ Add Rule');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () =>
    {
        mutate(draft =>
        {
            draft.push(structuredClone(schema.defaultRule()));
        });
    });
    footer.append(addBtn);
    for (const preset of schema.presets || [])
    {
        const presetBtn = makeElement(doc, 'button', 's-btn s-btn-sm', preset.label);
        presetBtn.type = 'button';
        presetBtn.addEventListener('click', () =>
        {
            mutate(draft =>
            {
                draft.push(structuredClone(preset.rule()));
            });
        });
        footer.append(presetBtn);
    }

    container.append(list, footer);
}
