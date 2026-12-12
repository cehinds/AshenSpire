// The part frame API the gestures and the part panel call. A box part (the rules text box) holds
// a frame and pins in the text box's layerFit; a text line holds its order in the flow and, when
// detached, a frame in percent of the text box. Writes go to the open art draft.
import config from './partFrameApi.json' with { type: 'json' };
import { FacePartById } from './faceSelection.js';
import { ContentEditorStore } from '../contentEditor/contentEditor.js';
import {
    AutoScaleFor,
    CurrentTextBox,
    FlowAttach,
    FlowDetach,
    FlowReorder as reorderFlow,
    IsDetached,
    RulesInForce,
} from '../engineAdapter.js';

const FIRST = 0;
const { paths, keys, percent, decimals } = config;

/** The frame fields and the pin the part panel shows, with labels, units and notes. */
export const PartFrameSchema = config.schema;

/**
 * A frame or pin number at the precision the frame fields use.
 * @param {*} value A number, or blank text, which is returned as it is.
 * @returns {*} The rounded number.
 */
export function RoundPartValue(value)
{
    return typeof value === 'number'
        ? Number(value.toFixed(decimals))
        : value;
}

function roundEntries(values)
{
    return Object.fromEntries(Object.entries(values ?? {})
        .map(([key, value]) => [key, RoundPartValue(value)]));
}

function roundedChange(change)
{
    const rounded = { ...change };
    if (change[keys.frame])
    {
        rounded[keys.frame] = roundEntries(change[keys.frame]);
    }
    if (change[keys.pin])
    {
        rounded[keys.pin] = {
            ...change[keys.pin],
            [keys.edges]: roundEntries(change[keys.pin][keys.edges]),
        };
    }

    return rounded;
}

async function artRoot()
{
    const store = await ContentEditorStore();
    await store.Load(config.file);

    return {
        store,
        root: store.Root(config.file),
    };
}

function dig(root, path)
{
    return path.reduce((node, key) => node?.[key], root);
}

function ensure(root, path)
{
    return path.reduce((node, key) =>
    {
        node[key] ??= {};

        return node[key];
    }, root);
}

function flowOf(root)
{
    return structuredClone(dig(root, paths.flow) ?? {});
}

function textIds()
{
    return RulesInForce().sections
        .filter((section) => section.scalesSize)
        .map((section) => section.id);
}

function faceOf(face)
{
    return face ?? document.querySelector(config.faceSelector);
}

function relativeFrame(element, face)
{
    const box = face.querySelector(config.textBoxSelector)?.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    if (!box || !box.width)
    {
        return {
            x: FIRST,
            y: FIRST,
            ...config.defaultDetachedSize,
        };
    }

    return {
        x: (rect.left - box.left) / box.width * percent,
        y: (rect.top - box.top) / box.height * percent,
        w: rect.width / box.width * percent,
        h: rect.height / box.height * percent,
    };
}

/**
 * Where a part is, as drawn and as set.
 * @param {Element} face The card face (the first one when left out).
 * @param {string} partId A selectable part id.
 * @returns {{clientRect: DOMRect|null, frame: object, pin: object, inFlow: boolean,
 *   autoScale: boolean}} autoScale off means the font size never changes when a box resizes. Read from
 *   the preview, so it matches what is drawn.
 */
export function ResolvePartFrame(face, partId)
{
    const host = faceOf(face);
    const part = FacePartById(partId);
    const element = part
        ? host?.querySelector(part.selector)
        : null;
    const layerId = config.layerParts[partId];
    const fit = layerId
        ? CurrentTextBox().layerFit?.layers?.[layerId] ?? {}
        : {};
    const flow = RulesInForce().flow ?? {};
    const detached = flow.detached?.[partId];

    return {
        clientRect: element?.getBoundingClientRect() ?? null,
        frame: layerId
            ? fit[keys.frame] ?? {}
            : detached ?? {},
        pin: fit[keys.pin] ?? {},
        autoScale: AutoScaleFor(
            partId,
            host?.getAttribute(config.cardTypeAttribute) ?? '',
            host?.getAttribute(config.cardIdAttribute) ?? '',
        ),
        inFlow: !layerId && !IsDetached(flow, partId),
    };
}

/**
 * Writes a part's frame and pin, replacing the keys given.
 * @param {string} partId The part.
 * @param {{frame?: object, pin?: object}} rawChange The frame values and pin to set.
 * @param {{scope?: string}} options The scope; frames are written for every card today.
 * @returns {Promise<void>}
 */
// Frames are written for every card today, so the scope is accepted and not yet used.
export async function WritePartFrame(partId, rawChange, options = {})
{
    const change = roundedChange(rawChange);
    const { store, root } = await artRoot();
    const layerId = config.layerParts[partId];
    if (layerId)
    {
        const fit = ensure(root, [...paths.layerFit, layerId]);
        Object.assign(fit, change);
    }
    else
    {
        const flow = flowOf(root);
        const next = FlowDetach(flow, partId, change.frame);
        ensure(root, paths.flow.slice(FIRST, -1))[paths.flow.at(-1)] = next;
    }
    store.MarkChanged(config.file);
}

async function writeFlow(change)
{
    const { store, root } = await artRoot();
    const flow = flowOf(root);
    ensure(root, paths.flow.slice(FIRST, -1))[paths.flow.at(-1)] = change(flow);
    store.MarkChanged(config.file);
}

/** Moves a text line to a slot (0 first) in the flow order. */
export function FlowReorder(partId, index)
{
    return writeFlow((flow) => reorderFlow(flow, textIds(), partId, index));
}

/** Sets the gap between the text lines, in % of the card width. */
export async function FlowGap(value)
{
    const { store, root } = await artRoot();
    const parent = ensure(root, paths.gap.slice(FIRST, -1));
    parent[paths.gap.at(-1)] = value;
    store.MarkChanged(config.file);
}

/** Detaches a text line to a frame of its own, where it is drawn now. */
export function DetachPart(partId, face)
{
    const host = faceOf(face);
    const part = FacePartById(partId);
    const element = host?.querySelector(part?.selector);
    const frame = element
        ? relativeFrame(element, host)
        : {
            x: FIRST,
            y: FIRST,
            ...config.defaultDetachedSize,
        };

    return writeFlow((flow) => FlowDetach(flow, partId, frame));
}

/** Returns a detached text line to the flow at its order slot. */
export function AttachPart(partId)
{
    return writeFlow((flow) => FlowAttach(flow, partId));
}
