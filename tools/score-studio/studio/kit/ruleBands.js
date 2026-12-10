// The clause bands of a triggered rule card: WHEN, IF, LIMIT, ODDS and DO. Each band lists its
// entries one row each, with a + at the band's right to add one and a hover × on a row to remove
// it. IF rows nest in AND/OR groups. Every change goes out through edit(change), where change
// takes the rule's clause lists and returns the new ones.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import vocabConfig from '../triggerVocabSchema.json' with { type: 'json' };
import { RequiredDefaults } from '../triggerVocabSchema.js';
import { OpenSaveSplitMenu } from './components/saveSplitButton.js';
import { MakeDragGrip } from './dragList.js';
import { StartNodeText } from './ruleNodeText.js';
import { IfScopePath } from '../triggerRuleNodeEdit.js';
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
    TreeAddSub,
    TreeGroup,
    TreeIndent,
    TreeOutdent,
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
const NONE_COUNT = 0;
const GROUP_KIND = rbConfig.kinds.group;
const LEAF_KIND = rbConfig.kinds.leaf;
const PRED_KIND = rbConfig.kinds.pred;
const vocab = vocabConfig;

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
    row.append(MakeDragGrip(doc, labels.dragRow, classes.rowGrip), ...parts);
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
    extraClass = '',
    label,
    rows,
    addTip,
    onAdd,
    bandKey,
})
{
    const band = MakeElement(
        doc,
        DomTag.Div,
        joinClasses(classes.clauseRow, classes.band, extraClass).trim(),
    );
    const list = MakeElement(doc, DomTag.Div, classes.rows);
    list.setAttribute(rbConfig.attributes.band, bandKey);
    list.append(...rows);
    const add = iconButton(doc, labels.addGlyph, addTip, classes.bandAdd);
    add.addEventListener(DomEvent.Click, onAdd);
    const head = MakeElement(doc, DomTag.Div, classes.bandHead);
    head.append(MakeElement(doc, DomTag.Span, pillClass, label), add);
    band.append(head, list);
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
        bandKey: rbConfig.bandKeys.when,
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
        bandKey: rbConfig.bandKeys.limit,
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
        bandKey: rbConfig.bandKeys.odds,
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

function shownDoFields(schema, action)
{
    const effect = (schema.effects || []).find(entry => entry.id === action.op);
    if (isVocabEffect(schema, action.op))
    {
        return shownArguments(effect.fields, action);
    }
    return (schema.doFields || [])
        .filter(field => !field.ops || field.ops.includes(action.op))
        .filter(field => !schema.amountField?.replaces.includes(field.key));
}

function amountEditors(ctx, action, index)
{
    const { doc, schema, edit } = ctx;
    if (!schema.amountField || isVocabEffect(schema, action.op))
    {
        return [];
    }
    return [schema.amountField.build({
        doc,
        action,
        commit: next => edit(change => (
            {
                ...change,
                dos: WithItem(change.dos, index, next),
            }
        )),
    })];
}

function isVocabEffect(schema, op)
{
    const isListed = (schema.effects || []).some(entry => entry.id === op);
    return isListed && !(schema.attributeOpIds || []).includes(op);
}

function actionWithOp(schema, action, op)
{
    const effect = (schema.effects || []).find(entry => entry.id === op);
    if (isVocabEffect(schema, op))
    {
        return {
            [rbConfig.actionKeys.op]: op,
            ...RequiredDefaults(effect.fields),
        };
    }
    return isVocabEffect(schema, action.op)
        ? { [rbConfig.actionKeys.op]: op }
        : {
            ...action,
            [rbConfig.actionKeys.op]: op,
        };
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
        picked => edit(change => (
            {
                ...change,
                dos: WithItem(change.dos, index, actionWithOp(schema, action, picked)),
            }
        )),
    );
    picker.style.minWidth = rbConfig.sizes.doPickerWidth;
    picker.style.width = rbConfig.sizes.doPickerWidth;
    const fields = shownDoFields(schema, action).map(field => fieldPair(ctx, field, action, setField));
    const effect = (schema.effects || []).find(entry => entry.id === action.op);
    const extra = isVocabEffect(schema, action.op)
        ? addArgumentButton(ctx, effect?.fields ?? [], action, setField)
        : [];
    return [picker, ...fields, ...amountEditors(ctx, action, index), ...extra];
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
        bandKey: rbConfig.bandKeys.do,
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

function defaultValueOf(field)
{
    const isChoice = [rbConfig.fieldTypes.select, rbConfig.fieldTypes.tag].includes(field?.type);
    const value = isChoice
        ? FieldChoices(field)[FIRST]?.id
        : field?.defaultValue ?? field?.min ?? '';
    return value ?? '';
}

function defaultLeaf(fields, key)
{
    const field = fields.find(entry => entry.key === key);
    return {
        kind: LEAF_KIND,
        field: key,
        value: defaultValueOf(field),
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

function conditionItems(schema)
{
    const fieldItems = (schema.ifFields || []).map(entry => (
        {
            id: entry.key,
            label: entry.label,
        }
    ));
    const predicateItems = (schema.predicates || []).map(predicate => (
        {
            id: vocab.predicatePrefix + predicate.id,
            label: predicate.label,
        }
    ));
    return [...fieldItems, ...predicateItems];
}

function pickedCondition(schema, key)
{
    if (!key.startsWith(vocab.predicatePrefix))
    {
        return defaultLeaf(schema.ifFields || [], key);
    }
    const id = key.slice(vocab.predicatePrefix.length);
    const predicate = (schema.predicates || []).find(entry => entry.id === id);
    return {
        kind: PRED_KIND,
        value: {
            [vocab.keys.predicate]: id,
            ...RequiredDefaults(predicate?.fields ?? []),
        },
    };
}

// Required arguments always show; an optional one shows once the rule has set it.
function shownArguments(fields, values)
{
    return fields.filter(field => field.required || values[field.key] !== undefined);
}

function withArgument(values, key, value)
{
    const next = { ...values };
    if (value === undefined)
    {
        delete next[key];
        return next;
    }
    next[key] = value;
    return next;
}

// The optional arguments the row does not show yet, offered from one "+ argument" button.
function addArgumentButton(ctx, fields, values, setField)
{
    const missing = fields.filter(field => !field.required && values[field.key] === undefined);
    if (missing.length === NONE_COUNT)
    {
        return [];
    }
    const button = MakeElement(ctx.doc, DomTag.Button, classes.btn, labels.addArgument);
    button.type = InputType.button;
    button.title = labels.addArgumentTip;
    button.addEventListener(DomEvent.Click, () => OpenSaveSplitMenu(
        button,
        () => missing.map(field => (
            {
                label: field.label,
                onPick: () => setField(field.key, defaultValueOf(field)),
            }
        )),
    ));
    return [button];
}

function predicateEditors(ctx, leaf, path)
{
    const predicate = (ctx.schema.predicates || [])
        .find(entry => entry.id === leaf.value[vocab.keys.predicate]);
    const fields = predicate?.fields ?? [];
    const setField = (key, value) => editTree(ctx, tree => TreeReplace(tree, path, {
        ...leaf,
        value: withArgument(leaf.value, key, value),
    }));
    return [
        ...shownArguments(fields, leaf.value)
            .map(field => fieldPair(ctx, field, leaf.value, setField)),
        ...addArgumentButton(ctx, fields, leaf.value, setField),
    ];
}

function leafParts(ctx, leaf, path)
{
    const { doc, schema } = ctx;
    const fields = schema.ifFields || [];
    const field = fields.find(entry => entry.key === leaf.field);
    const isPred = leaf.kind === PRED_KIND;
    const picker = MakeChoicePicker({
        doc,
        items: conditionItems(schema),
        value: isPred
            ? vocab.predicatePrefix + leaf.value[vocab.keys.predicate]
            : leaf.field,
        label: labels.ifField,
        width: rbConfig.sizes.ifFieldWidth,
        onPick: key => editTree(ctx, tree => TreeReplace(tree, path, pickedCondition(schema, key))),
    });
    if (isPred)
    {
        return [picker, ...predicateEditors(ctx, leaf, path)];
    }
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

function menuEntries(ctx, path, leaf, button)
{
    const index = path[path.length - defaults.one];
    const parent = path.slice(FIRST, -defaults.one).reduce(
        (group, step) => group.children[step],
        ctx.clauses.tree,
    );
    const hasNext = index < parent.children.length - defaults.one;
    const fields = ctx.schema.ifFields || [];
    const entries = [
        {
            applies: leaf && hasNext,
            label: labels.group,
            change: tree => TreeGroup(tree, path),
        },
        {
            applies: index > FIRST,
            label: labels.indent,
            change: tree => TreeIndent(tree, path),
        },
        {
            applies: path.length > defaults.one,
            label: labels.outdent,
            change: tree => TreeOutdent(tree, path),
        },
        {
            applies: leaf,
            label: labels.addSub,
            change: tree => TreeAddSub(tree, path, defaultLeaf(fields, fields[FIRST]?.key)),
        },
    ];
    const treeEntries = entries
        .filter(entry => entry.applies)
        .map(entry => (
            {
                label: entry.label,
                onPick: () => editTree(ctx, entry.change),
            }
        ));
    return [
        ...textEntries(ctx, button, {
            band: rbConfig.bandKeys.if,
            where: path,
        }),
        ...treeEntries,
    ];
}

function rowsUnder(list, scope)
{
    return [...list.children].filter(row =>
    {
        const path = row.getAttribute(rbConfig.attributes.path)?.split(rbConfig.pathJoin);
        return path && scope.every((step, position) => Number(path[position]) === step);
    });
}

function beginTextEdit(ctx, button, target)
{
    const { nodeEdit } = ctx.schema;
    const row = button.closest(rbConfig.selectors.row);
    const hiddenRows = target.band === rbConfig.bandKeys.if
        ? rowsUnder(row.parentElement, IfScopePath(target.where))
        : [row];
    StartNodeText({
        doc: ctx.doc,
        hiddenRows,
        text: nodeEdit.text(ctx.clauses, target),
        suggest: nodeEdit.suggest(target.band),
        evaluate: text =>
        {
            const result = nodeEdit.apply(ctx.clauses, target, text);
            return result.ok
                ? {
                    ok: true,
                    sentence: nodeEdit.sentence(ctx.rule, result.clauses),
                }
                : result;
        },
        onApply: text =>
        {
            const result = nodeEdit.apply(ctx.clauses, target, text);
            ctx.edit(() => result.clauses);
        },
    });
}

function textEntries(ctx, button, target)
{
    const { nodeEdit } = ctx.schema;
    if (!nodeEdit?.canEdit(ctx.clauses, target))
    {
        return [];
    }
    return [
        {
            label: labels.editAsText,
            onPick: () => beginTextEdit(ctx, button, target),
        },
    ];
}

function menuButton(ctx, entriesFor)
{
    const button = iconButton(ctx.doc, labels.moreGlyph, labels.moreTip, classes.rowMenu);
    button.addEventListener(DomEvent.Click, () => OpenSaveSplitMenu(
        button,
        () => entriesFor(button),
    ));
    return button;
}

function groupMenuButton(ctx, path, leaf)
{
    return menuButton(ctx, button => menuEntries(ctx, path, leaf, button));
}

// Rows of WHEN, LIMIT, ODDS and DO have one menu entry: Edit as text.
function addTextMenus(ctx, band, bandKey)
{
    const list = band.querySelector(rbConfig.selectors.rows);
    [...list.children].forEach((row, index) =>
    {
        row.append(menuButton(ctx, button => textEntries(ctx, button, {
            band: bandKey,
            where: index,
        })));
    });
    return band;
}

function groupAt(tree, groupPath)
{
    return groupPath.reduce((group, step) => group.children[step], tree);
}

function prefixOf(ctx, link)
{
    if (!link)
    {
        return null;
    }
    const group = groupAt(ctx.clauses.tree, link.groupPath);
    const toggle = MakeElement(
        ctx.doc,
        DomTag.Button,
        joinClasses(classes.iconButton, classes.toggle),
        labels[group.joiners[link.index]],
    );
    toggle.type = InputType.button;
    toggle.title = labels.toggleTip;
    toggle.addEventListener(
        DomEvent.Click,
        () => editTree(ctx, tree => TreeToggle(tree, link.groupPath, link.index)),
    );
    return toggle;
}

function leafRow(ctx, child, path, link)
{
    const row = rowElement(
        ctx.doc,
        [...leafParts(ctx, child, path)],
        () => editTree(ctx, tree => TreeRemove(tree, path)),
    );
    const depth = path.length - defaults.one;
    row.style.setProperty(rbConfig.cssVars.depth, String(depth));
    row.classList.toggle(classes.nested, depth > FIRST);
    row.setAttribute(rbConfig.attributes.path, path.join(rbConfig.pathJoin));
    const prefix = prefixOf(ctx, link);
    if (prefix)
    {
        row.append(prefix);
    }
    row.append(groupMenuButton(ctx, path, child.kind === LEAF_KIND));
    return row;
}

// Every condition is one flat row; a group's first row carries the joiner that links the group.
function ifRows(ctx, group, path, inherited)
{
    return group.children.flatMap((child, index) =>
    {
        const childPath = [...path, index];
        const link = index > FIRST
            ? {
                groupPath: path,
                index: index - defaults.one,
            }
            : inherited;
        return child.kind === GROUP_KIND
            ? ifRows(ctx, child, childPath, link)
            : [leafRow(ctx, child, childPath, link)];
    });
}

function ifBand(ctx)
{
    const { doc, schema, clauses } = ctx;
    const fields = schema.ifFields || [];
    return bandElement({
        doc,
        pillClass: classes.pillIf,
        bandKey: rbConfig.bandKeys.if,
        extraClass: classes.bandIf,
        label: labels.if,
        rows: ifRows(ctx, clauses.tree, [], null),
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
        rule,
        schema,
        edit,
        clauses: ReadClauses(rule),
    };
    const { bandKeys } = rbConfig;
    return [
        addTextMenus(ctx, whenBand(ctx), bandKeys.when),
        ifBand(ctx),
        addTextMenus(ctx, limitBand(ctx), bandKeys.limit),
        addTextMenus(ctx, oddsBand(ctx), bandKeys.odds),
        addTextMenus(ctx, doBand(ctx), bandKeys.do),
    ];
}
