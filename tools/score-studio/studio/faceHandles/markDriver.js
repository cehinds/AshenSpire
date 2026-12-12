// The hand-handle driver for the footer and right-edge marks (and their groups): moving writes
// the mark's offset, scaling writes its size, each into the mark box fields.
import {
    ApplyDrag,
    ApplyResize,
    IsInherited,
    MarkBoxKeys,
    ResolveMarkBox,
} from '../../engineAdapter.js';
import { MarkTargetOf, OpenMarkAdapter } from '../markConfigAdapters.js';
import { FacePartById } from '../faceSelection.js';
import config from './markDriver.json' with { type: 'json' };

const adapterCache = new Map();

function markCountFor(target, element)
{
    const counted = config.counts[target.name];
    if (!counted)
    {
        return 0;
    }
    const container = element.closest(counted.container) ?? element;
    return container.querySelectorAll(counted.marks).length;
}

function adapterFor(target, element)
{
    const count = markCountFor(target, element);
    const key = [target.name, count].join(config.keySeparator);
    if (!adapterCache.has(key))
    {
        adapterCache.set(key, OpenMarkAdapter(target, count));
    }
    return adapterCache.get(key);
}

function startBoxOf(adapter, markId)
{
    return IsInherited(markId)
        ? adapter.groupBox()
        : ResolveMarkBox(adapter.markGroupBox(), adapter.overrideOf(markId));
}

function markIdFor(entry)
{
    return FacePartById(entry.partId)?.kind === config.groupKind
        ? config.blank
        : entry.markId;
}

/** The driver for mark and mark-group parts. */
export const MarkDriver = {
    Corners: true,
    Edges: false,
    ScaleAnchor: config.scaleAnchor,
    Handles: (entry) => Boolean(MarkTargetOf(entry.partId)),
    async Begin(entry, element)
    {
        const adapter = await adapterFor(MarkTargetOf(entry.partId), element);
        const markId = markIdFor(entry);
        const box = startBoxOf(adapter, markId);
        const startSize = box[MarkBoxKeys.size];
        return {
            Move: (delta, options) => ApplyDrag(adapter, markId, box, delta, options),
            Scale: (factor, options, shift) =>
            {
                ApplyResize(adapter, markId, startSize, startSize * (factor - 1), options);
                if (shift)
                {
                    ApplyDrag(adapter, markId, box, shift, { snapOff: true });
                }
            },
        };
    },
};
