// Every edit the Layers panel makes. Each one is a single labelled undo step: the files are
// opened, the value changed, and the gesture closed so the change is recorded once.
import { ContentEditorStore } from '../../../contentEditor/contentEditor.js';
import { BeginContentGesture, EndContentGesture } from '../../contentUndo.js';
import {
    SetPartStates,
    SetPartStyle,
    SetPartZ,
} from './layersData.js';
import { SoloStates } from './layersModel.js';
import config from './layers.json' with { type: 'json' };
import contentConfig from '../../../contentEditor/contentEditor.json' with { type: 'json' };
import contentSettings from '../../../contentEditor/contentConfig.json' with { type: 'json' };
import { GameRootOf } from '../../../contentEditor/contentConfig.js';

const { words, labels, states } = config;
const gameRoot = GameRootOf(contentConfig);
const files = {
    ...config.files,
    views: config.files.views.replaceAll(contentSettings.gameRootToken, gameRoot),
    lock: config.files.lock.replaceAll(contentSettings.gameRootToken, gameRoot),
};

function fill(template, values)
{
    return Object.entries(values).reduce(
        (text, [key, value]) => text.replace(config.tokens[key], value),
        template,
    );
}

/** The two files the panel works in, loaded: { store, root, lockRoot }. */
export async function LoadLayerData()
{
    const store = await ContentEditorStore();
    if (!store)
    {
        return null;
    }
    await Promise.all([store.Load(files.views), store.Load(files.lock)]);
    return {
        store,
        root: store.Root(files.views),
        lockRoot: store.Root(files.lock),
    };
}

/** Runs one change as one undo step named `label`; resolves when it is recorded. */
export async function RunLayerEdit(label, change)
{
    const data = await LoadLayerData();
    if (!data)
    {
        return;
    }
    BeginContentGesture(label);
    try
    {
        change(data);
        data.store.MarkChanged(files.views);
        data.store.MarkChanged(files.lock);
    }
    finally
    {
        EndContentGesture();
    }
}

function layerName(row)
{
    return row.label;
}

/** Show or hide one layer across the target views. */
export function ToggleEye(row, viewIds)
{
    const hiding = row.state === states.show;
    const label = fill(labels.toggleEye, {
        what: hiding
            ? words.hide
            : words.show,
        layer: layerName(row),
    });
    return RunLayerEdit(label, ({ root }) => SetPartStates(root, viewIds, {
        [row.key]: hiding
            ? states.hide
            : states.show,
    }));
}

/** Solo a layer, or restore after solo; resolves with the solo record to keep. */
export async function SoloLayer(rows, row, solo, viewIds)
{
    const result = SoloStates(rows, row.key, solo, states);
    const label = fill(
        result.solo
            ? labels.solo
            : labels.unsolo,
        { layer: layerName(row) },
    );
    const written = result.solo
        ? result.states
        : Object.fromEntries(Object.entries(result.states).map(([key, state]) => [
            key,
            state === states.show
                ? states.inherit
                : state,
        ]));
    await RunLayerEdit(label, ({ root }) => SetPartStates(root, viewIds, written));
    return result.solo;
}

/** Lock or unlock layers together. */
export function SetLocked(rows, locked)
{
    const label = fill(labels.lock, {
        what: locked
            ? words.lock
            : words.unlock,
        layer: rows.map(layerName).join(config.markJoiner),
    });
    return RunLayerEdit(label, ({ lockRoot }) =>
    {
        const keys = new Set(lockRoot[files.lockKey]);
        rows.forEach((row) => (locked
            ? keys.add(row.key)
            : keys.delete(row.key)));
        lockRoot[files.lockKey] = [...keys];
    });
}

/** Unlock every layer. */
export function UnlockAll()
{
    return RunLayerEdit(labels.unlockAll, ({ lockRoot }) =>
    {
        lockRoot[files.lockKey] = [];
    });
}

/** Show every layer across the target views. */
export function ShowAll(rows, viewIds)
{
    const shown = Object.fromEntries(rows.map((row) => [row.key, states.show]));
    return RunLayerEdit(labels.showAll, ({ root }) => SetPartStates(root, viewIds, shown));
}

/** Rename a layer: the label is written to its part. */
export function RenameLayer(row, label)
{
    return RunLayerEdit(
        fill(labels.rename, { layer: layerName(row) }),
        ({ root }) => SetPartStyle(root, row.key, { label }),
    );
}

/** Set the opacity of layers together. */
export function SetOpacity(rows, opacity)
{
    const label = fill(labels.opacity, {
        layer: rows.map(layerName).join(config.markJoiner),
        value: opacity,
    });
    return RunLayerEdit(label, ({ root }) => rows
        .forEach((row) => SetPartStyle(root, row.key, { opacity })));
}

/** Set the blend mode of layers together. */
export function SetBlend(rows, blend)
{
    const label = fill(labels.blend, {
        layer: rows.map(layerName).join(config.markJoiner),
        value: blend,
    });
    return RunLayerEdit(label, ({ root }) => rows
        .forEach((row) => SetPartStyle(root, row.key, { blend })));
}

/** Write new stacking numbers (part id to z) for a reorder of one layer. */
export function ReorderLayer(row, zByPart)
{
    return RunLayerEdit(
        fill(labels.reorder, { layer: layerName(row) }),
        ({ root }) => SetPartZ(root, zByPart),
    );
}

/** Put layers back to full opacity, normal blend and the face's own order. */
export function ResetLayers(rows, defaults)
{
    const label = fill(labels.reset, { layer: rows.map(layerName).join(config.markJoiner) });
    return RunLayerEdit(label, ({ root }) => rows.forEach((row) => SetPartStyle(
        root,
        row.key,
        defaults,
    )));
}
