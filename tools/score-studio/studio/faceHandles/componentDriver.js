// The hand-handle driver for card frame components with per-card art settings (cost badge, art).
// Moving writes the component's x and y (percent of the card width and height); scaling writes its
// scale. Each gesture is written in one card edit, so one undo step brings the part back.
import { SelectedCardDef } from '../cardEdit.js';
import { SetCardComponentTransform } from '../cardComponentRows.js';
import { FacePartById } from '../faceSelection.js';
import config from './componentDriver.json' with { type: 'json' };

const { fields } = config;

function componentIdOf(entry)
{
    return FacePartById(entry.partId)?.componentId;
}

function startValues(componentId)
{
    const own = SelectedCardDef()?.art?.[config.componentsKey]?.[componentId] ?? {};
    return {
        x: own[fields.x] ?? config.zero,
        y: own[fields.y] ?? config.zero,
        scale: own[fields.scale] ?? config.unit,
    };
}

// A change in cqw (percent of the card width) is a different percent of the card height.
function heightPercent(cqw, element)
{
    const face = element.closest(config.faceSelector).getBoundingClientRect();
    return cqw * face.width / face.height;
}

/** The driver for components stored in card.art.components. */
export const ComponentDriver = {
    Corners: true,
    Edges: false,
    ScaleAnchor: [
        0.5,
        0.5,
    ],
    Handles: (entry) => Boolean(componentIdOf(entry)),
    async Begin(entry, element)
    {
        const componentId = componentIdOf(entry);
        const start = startValues(componentId);
        const write = (patch) => SetCardComponentTransform(componentId, patch);
        return {
            Move: (delta) => write({
                [fields.x]: start.x + delta.x,
                [fields.y]: start.y + heightPercent(delta.y, element),
            }),
            Scale: (factor, options, shift = { x: config.zero, y: config.zero }) => write({
                [fields.scale]: start.scale * factor,
                [fields.x]: start.x + shift.x,
                [fields.y]: start.y + heightPercent(shift.y, element),
            }),
        };
    },
};
