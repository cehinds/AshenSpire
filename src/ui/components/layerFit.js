// Applies the text box's layerFit setting to a face layer: fill another layer pulled in by an
// inset, or take its own x, y, w, h. A layer with no entry keeps its card layout rectangle.
import { balance } from '../../content/balance.js';
import { ExplicitRect, InsetRect } from '../../model/layerFit.js';
import { ResolveSpacing } from './boxSpacing.js';
import { CurrentTextBox } from './rulesTextBox.js';

const PERCENT = balance.illustratedCard.clips.percentScale;
const CURRENT_KEYS = balance.illustratedCard.rules.textBox.layerFit.rectKeys;

/** The fit set for one layer id, or null. */
export function LayerFitFor(layerId)
{
    return CurrentTextBox().layerFit?.layers?.[layerId] ?? null;
}

/**
 * The layer moved to where its fit puts it.
 * @param {object} layer The layer as resolved so far.
 * @param {object|null} base The layer it fills, resolved the same way, or null.
 * @param {object} fit The fit set for this layer.
 * @param {number} docWidth The card width in layer units.
 * @returns {object} The layer with its new x, y, w and h.
 */
export function FittedLayer(layer, base, fit, docWidth)
{
    const textBox = CurrentTextBox();
    const inset = base && fit.fitTo
        ? InsetRect(
            base,
            ResolveSpacing(fit.inset, textBox.spacing, {}, true),
            docWidth / PERCENT,
        )
        : null;
    if (inset)
    {
        return {
            ...layer,
            ...inset,
        };
    }

    return {
        ...layer,
        ...ExplicitRect(layer, fit, textBox.layerFit.rectKeys ?? CURRENT_KEYS),
    };
}
