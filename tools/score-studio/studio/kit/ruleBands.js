// The clause bands of a triggered rule card: WHEN, IF, LIMIT, ODDS and DO. Each band lists its
// entries one row each, with a + at the band's right to add one and a hover × on a row to remove
// it. IF rows nest in AND/OR groups. Every change goes out through edit(change), where change
// takes the rule's clause lists and returns the new ones.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { OpenSaveSplitMenu } from './components/saveSplitButton.js';
import {
    MakeElement,
    MakeFieldEditor,
    FieldChoices,
    MakeChoicePicker,
    MakeNumber,
    MakeSearchPicker,
} from './ruleFields.js';
import {
    LimitPers,
    ReadClauses,
    TreeAdd,
    TreeGroup,
    TreeRemove,
    TreeReplace,
    TreeToggle,
    WithItem,
    WithoutItem,
} from '../triggerRuleModel.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './dom.js';

const {
    classes,
    labels,
    defaults,
} = rbConfig;
const FIRST = 0;
const GROUP_KIND = rbConfig.kinds.group;
const LEAF_KIND = rbConfig.kinds.leaf;

function joinClasses(...names)
{
    return names.join(rbConfig.classJoin);
}

function iconButton(doc, glyph, title, className)
{
    const button = MakeElement(doc, DomTag.Button, joinClasses(classes.iconButton, className), glyph);
    button.type = InputType.button;
    button.title = title;
    return button;
}

function rowElement(doc, parts, onRemove, extraClass = '')
{
    const row = MakeElement(doc, DomTag.Div, joinClasses(classes.row, extraClass).trim());
    row.append(...parts);
    if (onRemove)
    {
        const remove = iconButton(doc, labels.removeGlyph, labels.removeRow, classes.rowRemove);
        remove.addEventListener(DomEvent.Click, onRemove);
        row.append(remove);
    }
    return row;
}

function bandElement({
    doc,
    pillClass,
    label,
    rows,
    addTip,
    onAdd,
})
{
    const band = MakeElement(doc, DomTag.Div, joinClasses(classes.clauseRow, classes.band));
    const list = MakeElement(doc, DomTag.Div, classes.rows);
    list.append(...rows);
    const add = iconButton(doc, labels.addGlyph, addTip, classes.bandAdd);
    add.addEventListener(DomEvent.Click, onAdd);
    band.append(MakeElement(doc, DomTag.Span, pillClass, label), list, add);
    return band;
}

function labelled(doc, text)
{
    return MakeElement(doc, DomTag.Span, classes.muted, text);
}

function firstUnused(options, used)
{
    const free = options.find(option => !used.includes(option.id));
    return (free ?? options[FIRST])?.id ?? '';
}

function whenBand(ctx)
{
    const { doc, schema, clauses, edit } = ctx;
    const canRemove = clauses.whens.length > defaults.one;
    const rows = clauses.whens.map((event, index) => rowElement(
        doc,
        [MakeSearchPicker(
            doc,
            schema.whenOptions,
            event,
            labels.triggerPlaceholder,
            picked => edit(change => (
                {
                    ...change,
                    whens: WithItem(change.whens, index, picked),
                }
            )),
        )],
        canRemove
            ? () => edit(change => (
                {
                    ...change,
                    whens: WithoutItem(change.whens, index),
                }
            ))
            : null,
    ));
    return bandElement({
        doc,
        pillClass: classes.pillWhen,
        label: labels.when,
        rows,
        addTip: labels.addWhen,
        onAdd: () => edit(change => (
            {
                ...change,
                whens: [...change.whens, firstUnused(schema.whenOptions, change.whens)],
            }
        )),
    });
}

function perOptions(schema)
{
    return LimitPers.map(per => (
        {
            id: per.id,
            label: schema.limitFields?.find(field => field.key === per.legacyKey)?.label ?? per.id,
        }
    ));
}

function limitBand(ctx)
{
    const { doc, schema, clauses, edit } = ctx;
    const options = perOptions(schema);
    const setLimit = (index, limit) => edit(change => (
        {
            ...change,
            limits: WithItem(change.limits, index, limit),
        }
    ));
    const rows = clauses.limits.map((limit, index) => rowElement(
        doc,
        [
            MakeChoicePicker({
                doc,
                items: options,
                value: limit.per,
                label: labels.limit,
                width: rbConfig.sizes.doSelectWidth,
                onPick: per => setLimit(index, {
                    ...limit,
                    per,
                }),
            }),
            MakeNumber(
                doc,
                limit.max,
                {
                    min: defaults.one,
                    max: defaults.limitMax,
                    ariaLabel: labels.limitMax,
                },
                max => setLimit(index, {
                    ...limit,
                    max: max ?? defaults.one,
                }),
            ),
        ],
        () => edit(change => (
            {
                ...change,
                limits: WithoutItem(change.limits, index),
            }
        )),
    ));
    return bandElement({
        doc,
        pillClass: classes.pillLimit,
        label: labels.limit,
        rows,
        addTip: labels.addLimit,
        onAdd: () => edit(change => (
            {
                ...change,
                limits: [
                    ...change.limits,
                    {
                        per: firstUnused(options, change.limits.map(limit => limit.per)),
                        max: defaults.one,
                    },
                ],
            }
        )),
    });
}

function oddsBand(ctx)
{
    const { doc, clauses, edit } = ctx;
    const rows = clauses.odds.map((pct, index) => rowElement(
        doc,
        [
            MakeNumber(
                doc,
                pct,
                {
                    min: defaults.chanceMin,
                    max: defaults.chanceMax,
                    ariaLabel: labels.chanceAria,
                },
                value => edit(change => (
                    {
                        ...change,
                        odds: WithItem(change.odds, index, value ?? defaults.chanceDefault),
                    }
                )),
            ),
            labelled(doc, labels.percent),
        ],
        () => edit(change => (
            {
                ...change,
                odds: WithoutItem(change.odds, index),
            }
        )),
    ));
    return bandElement({
        doc,
        pillClass: classes.pillOdds,
        label: labels.odds,
        rows,
        addTip: labels.addOdds,
        onAdd: () => edit(change => (
            {
                ...change,
                odds: [...change.odds, defaults.chanceDefault],
            }
        )),
    });
}

function sizedEditor(editor, field)
{
    const widthBy = {
        [rbConfig.fieldTypes.select]: rbConfig.sizes.doSelectWidth,
        [rbConfig.fieldTypes.tag]: rbConfig.sizes.doSelectWidth,
        [rbConfig.fieldTypes.number]: rbConfig.sizes.doNumberWidth,
    };
    const width = widthBy[field.type];
    if (width)
    {
        editor.style.width = width;
        editor.style.minWidth = width;
    }
    return editor;
}

function fieldPair(ctx, field, action, setField)
{
    const { doc } = ctx;
    const isSelect = [rbConfig.fieldTypes.select, rbConfig.fieldTypes.tag].includes(field.type);
    const editor = sizedEditor(MakeFieldEditor({
        doc,
        field,
        value: action[field.key],
        onChange: value => setField(
            field.key,
            value ?? field.defaultValue ?? defaults.actionFallback,
        ),
    }), field);
    const pair = MakeElement(doc, DomTag.Span, classes.pair);
    if (!isSelect)
    {
        pair.append(labelled(doc, field.label));
    }
    pair.append(editor);
    return pair;
}

function actionParts(ctx, action, index)
{
    const { doc, schema, edit } = ctx;
    const setField = (key, value) => edit(change => (
        {
            ...change,
            dos: WithItem(change.dos, index, {
                ...action,
                [key]: value,
            }),
        }
    ));
    const picker = MakeSearchPicker(
        doc,
        schema.doOptions,
        action.op || schema.doOptions[FIRST]?.id || '',
        labels.actionPlaceholder,
        picked => setField(rbConfig.actionKeys.op, picked),
    );
    picker.style.minWidth = rbConfig.sizes.doPickerWidth;
    picker.style.width = rbConfig.sizes.doPickerWidth;
    const shown = (schema.doFields || []).filter(field => !field.ops || field.ops.includes(action.op));
    const fields = shown.map(field => fieldPair(ctx, field, action, setField));
    return [picker, ...fields];
}

function doBand(ctx)
{
    const { doc, schema, clauses, edit } = ctx;
    const canRemove = clauses.dos.length > defaults.one;
    const rows = clauses.dos.map((action, index) => rowElement(
        doc,
        actionParts(ctx, action, index),
        canRemove
            ? () => edit(change => (
                {
                    ...change,
                    dos: WithoutItem(change.dos, index),
                }
            ))
            : null,
        classes.rowDo,
    ));
    return bandElement({
        doc,
        pillClass: classes.pillDo,
        label: schema.doLabel || labels.do,
        rows,
        addTip: labels.addDo,
        onAdd: () => edit(change => (
            {
                ...change,
                dos: [...change.dos, structuredClone(schema.defaultRule().do[FIRST] ?? {})],
            }
        )),
    });
}

function defaultLeaf(fields, key)
{
    const field = fields.find(entry => entry.key === key);
    const first = field
        ? FieldChoices(field)[FIRST]?.id
        : undefined;
    const isChoice = [rbConfig.fieldTypes.select, rbConfig.fieldTypes.tag].includes(field?.type);
    const value = isChoice
        ? first
        : field?.defaultValue ?? field?.min ?? '';
    return {
        kind: LEAF_KIND,
        field: key,
        value: value ?? '',
    };
}

function editTree(ctx, change)
{
    ctx.edit(clauses => (
        {
            ...clauses,
            tree: change(clauses.tree),
        }
    ));
}

function leafParts(ctx, leaf, path)
{
    const { doc, schema } = ctx;
    const fields = schema.ifFields || [];
    const field = fields.find(entry => entry.key === leaf.field);
    const picker = MakeChoicePicker({
        doc,
        items: fields.map(entry => (
            {
                id: entry.key,
                label: entry.label,
            }
        )),
        value: leaf.field,
        label: labels.ifField,
        width: rbConfig.sizes.ifFieldWidth,
        onPick: key => editTree(ctx, tree => TreeReplace(tree, path, defaultLeaf(fields, key))),
    });
    const value = field
        ? MakeFieldEditor({
            doc,
            field,
            value: leaf.value,
            onChange: next => editTree(ctx, tree => (
                next === undefined
                    ? TreeRemove(tree, path)
                    : TreeReplace(tree, path, {
                        ...leaf,
                        value: next,
                    })
            )),
        })
        : labelled(doc, String(leaf.value));
    return [picker, value];
}

function groupMenuButton(ctx, path)
{
    const button = iconButton(ctx.doc, labels.moreGlyph, labels.moreTip, classes.rowMenu);
    button.addEventListener(DomEvent.Click, () => OpenSaveSplitMenu(button, () => [
        {
            label: labels.group,
            onPick: () => editTree(ctx, tree => TreeGroup(tree, path)),
        },
    ]));
    return button;
}

function prefixOf(ctx, group, groupPath, index, depth)
{
    if (index === FIRST)
    {
        return null;
    }
    const toggle = MakeElement(
        ctx.doc,
        DomTag.Button,
        joinClasses(classes.iconButton, classes.toggle),
        labels[group.joiners[index - defaults.one]],
    );
    toggle.type = InputType.button;
    toggle.title = labels.toggleTip;
    toggle.style.setProperty(rbConfig.cssVars.depth, String(depth));
    toggle.addEventListener(
        DomEvent.Click,
        () => editTree(ctx, tree => TreeToggle(tree, groupPath, index - defaults.one)),
    );
    return toggle;
}

function leafRow(ctx, child, path, prefix)
{
    const isFirstRoot = path.length === defaults.one && path[FIRST] === FIRST;
    const canGroup = child.kind === LEAF_KIND && !isFirstRoot;
    const row = rowElement(
        ctx.doc,
        [...leafParts(ctx, child, path)],
        () => editTree(ctx, tree => TreeRemove(tree, path)),
    );
    if (prefix)
    {
        row.append(prefix);
    }
    if (canGroup)
    {
        row.append(groupMenuButton(ctx, path));
    }
    return row;
}

function ifRows(ctx, group, path)
{
    const depth = path.length;
    return group.children.map((child, index) =>
    {
        const childPath = [...path, index];
        const prefix = prefixOf(ctx, group, path, index, depth);
        if (child.kind !== GROUP_KIND)
        {
            return leafRow(ctx, child, childPath, prefix);
        }
        const box = MakeElement(ctx.doc, DomTag.Div, classes.subgroup);
        const nested = MakeElement(ctx.doc, DomTag.Div, classes.rows);
        nested.append(...ifRows(ctx, child, childPath));
        box.append(nested);
        if (prefix)
        {
            box.append(prefix);
        }
        return box;
    });
}

function ifBand(ctx)
{
    const { doc, schema, clauses } = ctx;
    const fields = schema.ifFields || [];
    return bandElement({
        doc,
        pillClass: classes.pillIf,
        label: labels.if,
        rows: ifRows(ctx, clauses.tree, []),
        addTip: labels.addIf,
        onAdd: () => editTree(ctx, tree => TreeAdd(
            tree,
            [],
            defaultLeaf(fields, fields[FIRST]?.key),
        )),
    });
}

/**
 * The five bands of a rule. edit(change) writes the rule after change(clauses) gives new lists.
 */
export function BuildRuleBands({
    doc,
    rule,
    schema,
    edit,
})
{
    const ctx = {
        doc,
        schema,
        edit,
        clauses: ReadClauses(rule),
    };
    return [
        whenBand(ctx),
        ifBand(ctx),
        limitBand(ctx),
        oddsBand(ctx),
        doBand(ctx),
    ];
}
