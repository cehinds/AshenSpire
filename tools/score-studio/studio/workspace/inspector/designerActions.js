import config from './inspectorDesigner.json' with { type: 'json' };
import bar from './propertyBar.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { BindMenu, ShowMenu, AnchorMenu } from '../kit/menu.js';
import { state } from '../../studioState.js';
import creation from '../creation/creation.json' with { type: 'json' };
import { Button } from '../authorControls.js';
import { InheritanceFor } from './designerLinks.js';
import { CloseNavPopup, OpenNavPopup } from '../nav/navPopup.js';
import { WorkspaceToast } from '../kit/toast.js';
import { GetLayoutName } from '../panels/panelsStore.js';
import { FieldTypes, FieldValueFrom, RecordsOf } from '../kinds/kindRecords.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { InspectorTarget, NotifyInspectorChange } from './inspectorState.js';
import { RuleActionOptions } from './ruleLinkAction.js';
import { CurrentDesign } from './designerModes.js';

const { words, classes } = config;
const favorites = new Map();
let clipboard;

function pinKey(scope)
{
    return config.favoriteKey + JSON.stringify([GetLayoutName(), InspectorTarget()?.kind, scope]);
}

function pinned(key)
{
    if (!favorites.has(key))
    {
        const stored = ReadStoredJson(key, []);
        favorites.set(key, new Set(Array.isArray(stored) ? stored : []));
    }
    return favorites.get(key);
}

function toggle(row)
{
    const ids = pinned(row.favoriteKey);
    if (ids.has(row.id))
    {
        ids.delete(row.id);
    }
    else
    {
        ids.add(row.id);
    }
    const list = [...ids];
    WriteStoredJson(row.favoriteKey, list);
    if (JSON.stringify(ReadStoredJson(row.favoriteKey, null)) !== JSON.stringify(list))
    {
        WorkspaceToast(layout.words.unsaved, null);
    }
    NotifyInspectorChange();
}

function copy(row)
{
    clipboard = structuredClone(row.value === undefined ? row.text : row.value);
    WorkspaceToast(words.copied, null);
}

function pastedValue(row)
{
    if (row.locked || clipboard == null)
    {
        return undefined;
    }
    if (row.choices?.some(choice => choice.value === clipboard))
    {
        return clipboard;
    }
    if (row.range)
    {
        return Number.isFinite(clipboard)
            && clipboard >= row.range.min && clipboard <= row.range.max
            && (!row.range.whole || Number.isInteger(clipboard))
            ? clipboard
            : undefined;
    }
    const field = row.schema;
    if (field && !row.choices && FieldValueFrom(field, clipboard) === clipboard)
    {
        return clipboard;
    }
    return undefined;
}

function relationships(row)
{
    const rows = CurrentDesign()?.groups?.[layout.scopes.fields] ?? [];
    const spec = inspector.basics.fields.find(field => field.id === row.id);
    const dependencies = row.display
        ? {
            source: row.source,
            keys: spec?.keys,
            derived: spec?.derived,
            weight: row.weight?.key,
            visibleWhen: row.display.when ? {
                id: row.display.when,
                test: row.display.test,
                value: row.display.value,
            } : undefined,
            controlsVisibilityOf: rows.filter(field => field.when === row.id)
                .map(field => field.alias || field.label),
        }
        : { schema: row.schema, action: row.action, arguments: row.args };
    return {
        property: row.id,
        value: row.value ?? row.text,
        ...dependencies,
    };
}

function dependencies(row, anchor)
{
    const body = El(DomTag.Div, classes.source);
    const data = relationships(row);
    const target = InspectorTarget();
    const type = creation.types.find(entry => entry.kind === target?.kind);
    const keys = data.keys ?? [row.schema?.key ?? row.id];
    const links = type && state.creationLinks?.length
        ? InheritanceFor(target, keys, state.creationLinks,
            type.kind === creation.keys.card ? state.cards : RecordsOf(type.kind))
        : [];
    if (links.length)
    {
        const list = El(DomTag.Div, classes.actions);
        for (const link of links)
        {
            const prefix = link.parent ? words.inherited : words.affected;
            const label = [prefix, link.name, ...link.keys].join(config.separator);
            list.append(Button(label, async () =>
            {
                const { GoToJson } = await import('../nav/navActions.js');
                CloseNavPopup();
                GoToJson(link);
            }, classes.button));
        }
        body.append(list);
    }
    function describe(label, ...values)
    {
        if (values.length)
        {
            body.append(El(DomTag.Div, classes.note, [label, ...values].join(config.separator)));
        }
    }
    describe(words.sourceKeys, ...keys);
    if (data.weight)
    {
        describe(words.weight, data.weight, row.weight.text);
    }
    if (data.visibleWhen)
    {
        const { id, test, value } = data.visibleWhen;
        describe(words.visibility, id, config.conditions.find(item => item.value === test)?.label,
            value);
    }
    describe(words.dependents, ...(data.controlsVisibilityOf ?? []));
    body.append(El(DomTag.Pre, '', JSON.stringify(data, null, config.jsonSpaces)));
    OpenNavPopup({
        title: [row.label, words.dependencies].join(config.separator),
        anchor,
        body,
    });
}

async function navigate(references)
{
    const actions = await import('../keys/keysInspected.js');
    return references
        ? actions.FindReferencesInspected()
        : actions.GoToJsonInspected();
}

function definition(row)
{
    if (row.schema?.type === FieldTypes.ref && row.value)
    {
        return {
            label: words.definition,
            async run()
            {
                const { GoToJson } = await import('../nav/navActions.js');
                GoToJson({ kind: row.schema.kind, id: row.value });
            },
        };
    }
    if (row.display)
    {
        return RuleActionOptions(row.id, row.value).action;
    }
    return null;
}

/** Stable favorite ordering preserves source indices, including indexed upgrade actions. */
export function FavoriteRows(scope, rows)
{
    const favoriteKey = pinKey(scope);
    const ids = pinned(favoriteKey);
    return rows.map(row => row.id
        ? { ...row, favoriteKey, favorite: ids.has(row.id) }
        : row)
        .sort((left, right) => Number(!!right.favorite) - Number(!!left.favorite));
}

/** Returns only actions supported by the current field and its original edit transaction. */
export function PropertyCommands(row, anchor, options)
{
    const result = [{ label: words.copy, run: () => copy(row) }];
    const value = pastedValue(row);
    if (options.apply && value !== undefined && value !== row.value)
    {
        result.push({ label: words.paste, run: () => options.apply(row, value) });
    }
    if (row.favoriteKey)
    {
        result.push({
            label: row.favorite ? words.unpin : words.pin,
            run: () => toggle(row),
        });
    }
    if (options.extra)
    {
        result.push(...options.extra());
    }
    const link = definition(row);
    if (link)
    {
        result.push(link);
    }
    result.push(
        { label: words.dependencies, run: () => dependencies(row, anchor) },
        { label: words.code, run: options.code ?? (() => navigate(false)) },
        { label: words.references, run: () => navigate(true) },
    );
    return result;
}

/**
 * The keyboard menu and right-click share one set of available operations.
 * @param {HTMLElement} cell Value container.
 * @param {object} row Current field.
 * @param {object} options Supported edits.
 * @param {HTMLElement} key Field label in the adjacent column.
 * @returns {HTMLButtonElement} Menu trigger.
 */
export function ActionButton(
    cell,
    row,
    options,
    key,
)
{
    const button = El(DomTag.Button, classes.menu, words.options);
    const items = () => PropertyCommands(row, button, options);
    button.title = [words.more, row.label].join(config.space);
    button.setAttribute(DomAttr.ariaLabel, button.title);
    BindMenu(button, items);
    const show = event =>
    {
        event.preventDefault();
        event.stopPropagation();
        button.focus();
        ShowMenu(button, items());
        AnchorMenu(button);
    };
    cell.addEventListener(DomEvent.ContextMenu, show);
    key?.addEventListener(DomEvent.ContextMenu, show);
    cell.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.shiftKey && event.key === bar.contextKey)
        {
            show(event);
        }
    });
    return button;
}
