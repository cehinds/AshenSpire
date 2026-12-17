// The right-click menu on the parts of a card face: undo and redo, pick another layer, reset a
// part, edit its rule, copy and paste a text style, hide it in the shown view, and for a footer
// mark change or remove it. The menu is the Studio's shared context menu; this only builds items.
import { ContextMenu } from './kit/contextMenu.js';
import {
    ApplyFaceSelection,
    FacePartById,
    ParentPartOf,
    PartsAtPoint,
    SameFaceEntry,
    SelectedFaceParts,
} from './faceSelection.js';
import { SelectModes } from './selectionModes.js';
import { RedoLast, UndoLast } from './history.js';
import { state } from './studioState.js';
import { OnlyThisCardType, SetOnlyThisCardType } from './faceHandles/sharedRule.js';
import {
    CopyTextStyle,
    PasteTextStyle,
    ResetTextPart,
} from './faceHandles/textDriver.js';
import { ComponentIdForEdit, ResetComponent } from './faceHandles/componentDriver.js';
import { ResetBox } from './faceHandles/boxDriver.js';
import { CategoryOwnsMark, NoMark, SetCategoryMark } from './faceHandles/markChange.js';
import { ACTION_SIGILS, SetVisibility } from '../engineAdapter.js';
import { ContentEditorStore } from '../contentEditor/contentEditor.js';
import { PreviewViewId, ShowsGameView } from './workspace/cardPreview/cardPreviewViewSwitcher.js';
import partPanel from './partPanel.json' with { type: 'json' };
import { BeginContentGesture, EndContentGesture } from './contentUndo.js';
import config from './faceContextMenu.json' with { type: 'json' };

const { words, tokens, kinds } = config;
let copiedStyle = null;
let menu = null;

function fill(template, values)
{
    return Object.entries(values)
        .reduce((text, [key, value]) => text.replace(tokens[key], value), template);
}

function partLabel(entry)
{
    return FacePartById(entry?.partId)?.label ?? words.unnamed;
}

function kindOf(entry)
{
    return FacePartById(entry.partId)?.kind;
}

// Right-clicking a part that is already selected keeps the selection; another part replaces it.
function targetEntry(parts)
{
    const selected = SelectedFaceParts();
    const chosen = parts.find((item) => selected.some((entry) => SameFaceEntry(entry, item.entry)));
    return (chosen ?? parts[0]).entry;
}

function sigilItems()
{
    return Object.entries(ACTION_SIGILS).map(([id, mark]) => ({
        id,
        label: mark.label ?? id,
        action: 'setMark',
        args: { sigil: id },
    }));
}

function enabledFor(item, context)
{
    const { entry } = context;
    const kind = kindOf(entry);
    const isText = kind === kinds.text;
    const isBox = entry.partId === kinds.box;
    const transformable = isText || isBox || Boolean(ComponentIdForEdit(entry));
    const rules = {
        undo: state.undoStack.length > 0,
        redo: state.redoStack.length > 0,
        selectParent: Boolean(ParentPartOf(entry)),
        selectLayer: context.parts.length > 1,
        resetPosition: transformable,
        resetSize: transformable,
        copyStyle: isText,
        pasteStyle: isText && Boolean(copiedStyle),
        hideInView: ShowsGameView() && Boolean(partPanel.visibility.partMap[entry.partId]),
        changeMark: kind === kinds.mark,
        removeMark: kind === kinds.mark,
    };
    return rules[item.id] ?? true;
}

function itemFor(item, context)
{
    if (item.separator)
    {
        return item;
    }
    if (item.id === 'removeMark' || item.id === 'changeMark')
    {
        if (kindOf(context.entry) !== kinds.mark)
        {
            return null;
        }
    }
    const built = {
        ...item,
        enabled: enabledFor(item, context),
    };
    if (item.id === 'onlyType' && OnlyThisCardType())
    {
        built.label = words.onlyTypeOn;
    }
    if (item.id === 'selectLayer')
    {
        built.items = context.parts.slice(0, config.layerLimit).map((layer, index) => ({
            id: String(index),
            label: partLabel(layer.entry),
            action: 'selectAt',
            args: { index },
        }));
    }
    if (item.id === 'changeMark')
    {
        built.items = sigilItems();
        delete built.action;
    }
    return built;
}

function itemsFor(context)
{
    return config.items.map((item) => itemFor(item, context)).filter(Boolean);
}

// Moveable's drag area and handles sit above the card, so the press target is not inside the
// host; the point is.
function inHostAt(target, x, y)
{
    return config.hostSelectors.some((selector) => target.closest?.(selector)
        || [...document.querySelectorAll(selector)].some((host) =>
        {
            const rect = host.getBoundingClientRect();
            return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        }));
}

function resolvePress({ target, x, y })
{
    const inHost = inHostAt(target, x, y);
    const parts = inHost
        ? PartsAtPoint(x, y)
        : [];
    if (!parts.length)
    {
        return null;
    }
    const entry = targetEntry(parts);
    const context = { entry, parts };
    return {
        items: itemsFor(context),
        context,
    };
}

async function inGesture(label, work)
{
    BeginContentGesture(label);
    try
    {
        await work();
    }
    finally
    {
        EndContentGesture();
    }
}

function cardNameOf(element)
{
    return element.closest(config.faceSelector)?.dataset[config.cardTypeKey] ?? words.unnamed;
}

async function setMark(entry, sigil)
{
    const mark = sigil === NoMark
        ? words.noMarkWord
        : sigil;
    const label = fill(words.markLabel, {
        card: cardNameOf(entry.element),
        mark,
    });
    // Only a mark the category names itself is the category's to change.
    if (!await CategoryOwnsMark(entry.element, entry.markId))
    {
        return;
    }
    await inGesture(label, () => SetCategoryMark(entry.element, sigil));
}

async function resetPart(entry, what)
{
    const componentId = FacePartById(entry.partId)?.componentId;
    if (componentId)
    {
        return ComponentIdForEdit(entry) && ResetComponent(componentId, what);
    }
    const label = fill(words.resetLabel, {
        what,
        part: partLabel(entry),
    });
    const work = kindOf(entry) === kinds.text
        ? () => ResetTextPart(entry, entry.element, what)
        : () => ResetBox(entry);
    await inGesture(label, work);
}

async function pasteStyle(entry)
{
    await inGesture(
        fill(words.styleLabel, { part: partLabel(entry) }),
        () => PasteTextStyle(entry, entry.element, copiedStyle),
    );
}

async function hideInView(entry)
{
    const { visibility } = partPanel;
    const store = await ContentEditorStore();
    await store.Load(visibility.file);
    const root = store.Root(visibility.file)[visibility.rootKey];
    const label = fill(words.hideLabel, { part: partLabel(entry) });
    await inGesture(label, () =>
    {
        root[visibility.viewsKey] = SetVisibility(
            root[visibility.viewsKey],
            PreviewViewId(),
            [visibility.partMap[entry.partId]],
            config.hideState,
            visibility.inherit,
        );
        store.MarkChanged(visibility.file);
    });
}

const Actions = {
    undo: () => UndoLast(),
    redo: () => RedoLast(),
    selectParent: (args, { entry }) =>
        ApplyFaceSelection([ParentPartOf(entry)], SelectModes.replace),
    selectAt: ({ index }, { parts }) =>
        ApplyFaceSelection([parts[index].entry], SelectModes.replace),
    editRule: (args, { entry }) => ApplyFaceSelection([entry], SelectModes.replace),
    onlyType: () => SetOnlyThisCardType(!OnlyThisCardType()),
    reset: ({ what }, { entry }) => resetPart(entry, what),
    copyStyle: async (args, { entry }) =>
    {
        copiedStyle = await CopyTextStyle(entry, entry.element);
    },
    pasteStyle: (args, { entry }) => pasteStyle(entry),
    hideInView: (args, { entry }) => hideInView(entry),
    setMark: ({ sigil }, { entry }) => setMark(entry, sigil),
    removeMark: (args, { entry }) => setMark(entry, NoMark),
};

function run(action, args, context)
{
    return Actions[action]?.(args ?? {}, context);
}

/** The menu items for a part and the parts under it, as the card's right-click shows them. */
export function FaceMenuItemsFor(entry, parts)
{
    return itemsFor({ entry, parts });
}

/** Runs one of those items; `context` is { entry, parts }. */
export function RunFaceMenuAction(action, args, context)
{
    return run(action, args, context);
}

/** Starts the right-click menu on the card preview hosts; later calls do nothing more. */
export function InstallFaceContextMenu()
{
    if (menu)
    {
        return;
    }
    menu = new ContextMenu({
        doc: document,
        resolve: resolvePress,
        run,
    });
    menu.Attach(document);
}
