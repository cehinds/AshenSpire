import cutoutFields from '../contentEditor/fieldSets/cutoutComposition.json' with { type: 'json' };
import { StatusTreatmentAssets, StatusTreatmentBlendModes } from '../../../src/ui/cardStatusSymbols.js';
import { SearchableChoice } from './kit/searchableChoice.js';
import config from './designComponents.json' with { type: 'json' };

export function ComponentField(label, control)
{
    const line = document.createElement('label');
    line.className = config.classes.field;
    const title = document.createElement('span');
    title.textContent = label;
    line.append(title, control);
    return line;
}

export function ComponentSelect(options, value, label, change, termsFor)
{
    const select = document.createElement('select');
    select.setAttribute('aria-label', label);
    for (const option of options)
    {
        select.add(new Option(option.label, option.id));
    }
    select.value = value ?? '';
    select.addEventListener('change', () => change(select.value));
    return SearchableChoice(select, { label, termsFor });
}

function selectField(field, current, change, balance)
{
    const layered = Boolean(field.from);
    const isCutout = field.path.endsWith('.assetId');
    let options;
    if (isCutout)
    {
        const assets = { ...StatusTreatmentAssets, ...balance.cardArt.artLibraryCutouts };
        options = Object.entries(assets).map(([id, asset]) => ({ id, label: asset.name || id }));
        options.sort((left, right) => left.label.localeCompare(right.label));
    }
    else if (layered)
    {
        options = StatusTreatmentBlendModes.map(id => ({ id, label: id }));
    }
    else
    {
        options = Object.entries(field.options).map(([id, label]) => ({ id, label }));
    }
    if (field.allowEmpty)
    {
        options.unshift({ id: '', label: field.emptyText });
    }
    return ComponentSelect(options, current, field.label, change);
}

function inputValue(field, input)
{
    if (field.type === 'tags')
    {
        return [...new Set(input.value.split(',').map(tag => tag.trim()).filter(Boolean))];
    }
    if (field.type === 'number' && input.value !== '')
    {
        return input.valueAsNumber;
    }
    return input.value;
}

function finishField(field, current, change, balance)
{
    const holder = document.createElement('span');
    const custom = document.createElement('input');
    custom.type = config.inputTypes.text;
    custom.setAttribute('aria-label', config.text.customFilter);
    custom.value = current || '';
    custom.addEventListener('input', () => change(custom.value));
    const choices = new Map(Object.values(balance.illustratedCard.trims)
        .map(trim => [trim.finish, { id: trim.finish, label: trim.name }]));
    const customId = 'custom';
    custom.hidden = choices.has(current) || !current;
    const options = [
        { id: '', label: config.text.empty },
        ...choices.values(),
        { id: customId, label: config.text.customFinish },
    ];
    const select = ComponentSelect(options, custom.hidden ? current : customId, field.label, id =>
    {
        custom.hidden = id !== customId;
        if (custom.hidden)
        {
            custom.value = id;
        }
        else
        {
            custom.focus();
        }
        change(custom.value);
    });
    holder.append(select, custom);
    return holder;
}

function controlFor(field, current, change, balance)
{
    if (field.type === 'finish')
    {
        return finishField(field, current, change, balance);
    }
    if (field.type === 'select')
    {
        return selectField(field, current, change, balance);
    }
    const input = document.createElement('input');
    input.type = ['number', 'color'].includes(field.type) ? field.type : 'text';
    if (field.type === 'number')
    {
        input.step = 'any';
        const range = config.ranges[field.path.split('.').at(-1)];
        if (range)
        {
            [input.min, input.max] = range;
        }
    }
    input.value = field.type === 'tags' ? (current || []).join(', ') : current ?? '';
    input.setAttribute('aria-label', field.label);
    input.addEventListener('input', () => change(inputValue(field, input)));
    return input;
}

function propertyField(field, value, balance, change)
{
    const keys = field.path.split('.');
    const key = keys.at(-1);
    const group = keys.length > 1 ? keys[0] : null;
    const current = (group ? value[group] : value)?.[key];
    const control = controlFor(field, current, updated =>
    {
        const target = group ? (value[group] ??= {}) : value;
        if (updated === '' && field.omitEmpty !== false)
        {
            delete target[key];
            if (group && !Object.keys(target).length)
            {
                delete value[group];
            }
        }
        else
        {
            target[key] = updated;
        }
        change();
    }, balance);
    const row = ComponentField(field.label, control);
    if (field.hint)
    {
        row.title = field.hint;
    }
    return row;
}

export function ComponentFields(kind, value, balance, change)
{
    const schema = config.kinds[kind];
    const rows = schema.fields.map(field => propertyField(field, value, balance, change));
    for (const layer of schema.layers || [])
    {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = config.text[layer];
        const fields = cutoutFields.filter(field => field.path.startsWith(layer + '.'));
        details.append(summary, ...fields.map(field => propertyField(field, value, balance, change)));
        rows.push(details);
    }
    return rows;
}
