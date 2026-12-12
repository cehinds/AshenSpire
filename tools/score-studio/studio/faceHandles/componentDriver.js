// The hand-handle driver for card frame components with per-card art settings (art and badges).
// Moving writes the component's x and y (percent of the card width and height); scaling writes its
// scale. Each gesture is written in one card edit, so one undo step brings the part back.
import { SelectedCardDef } from '../cardEdit.js';
import { SetCardComponentTransform } from '../cardComponentRows.js';
import { FacePartById } from '../faceSelection.js';
import preview from '../workspace/config/cardPreview.json' with { type: 'json' };
import config from './componentDriver.json' with { type: 'json' };

const { fields } = config;

/** A comparison or stress card may be visible beside the card being edited. */
export function ComponentIdForEdit(entry)
{
    const key = entry.faceKey;
    if (key?.startsWith(preview.faceKeyPrefix) && key !== preview.faceKeyPrefix + SelectedCardDef()?.id)
    {
        return undefined;
    }
    return FacePartById(entry.partId)?.componentId;
}

/** Return the current per-card values with neutral defaults for omitted overrides. */
export function ComponentValues(componentId)
{
    const own = SelectedCardDef()?.art?.[config.componentsKey]?.[componentId] ?? {};
    return {
        x: own[fields.x] ?? config.zero,
        y: own[fields.y] ?? config.zero,
        scale: own[fields.scale] ?? config.unit,
    };
}

/** Reset one group without disturbing other per-card appearance settings. */
export function ResetComponent(componentId, group)
{
    const controls = config.controls.filter((field) => !group || field.group === group);
    SetCardComponentTransform(componentId, Object.fromEntries(
        controls.map((field) => [field.key, field.neutral]),
    ));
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
    ScaleAnchor: config.scaleAnchor,
    Handles: (entry) => Boolean(ComponentIdForEdit(entry)),
    async Begin(entry, element)
    {
        const componentId = ComponentIdForEdit(entry);
        const start = ComponentValues(componentId);
        const cardId = SelectedCardDef()?.id;
        const write = (patch) =>
        {
            if (componentId && cardId && SelectedCardDef()?.id === cardId)
            {
                SetCardComponentTransform(componentId, patch);
            }
        };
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
