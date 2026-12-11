// Applies the text box's layerFit setting to a face layer: a frame in percent of the card with
// any edge pinned to another layer by an offset. An older fit (fitTo and an inset, or x, y, w, h)
// reads as the same frame and pin, so it draws as it always did. A layer with no entry keeps its
// card layout rectangle.
import { balance } from '../../content/balance.js';
import { FrameFromFit, FrameSet, ResolveFrameRect } from '../../model/partFrame.js';
import { ExplicitRect } from '../../model/layerFit.js';
import { ResolveSpacing } from './boxSpacing.js';
import { CurrentTextBox } from './rulesTextBox.js';

const LAYER_FIT = balance.illustratedCard.rules.textBox.layerFit;
const CURRENT_KEYS = LAYER_FIT.rectKeys;

/** The fit set for one layer id, or null. */
export function LayerFitFor(layerId)
{
  return CurrentTextBox().layerFit?.layers?.[layerId] ?? null;
}

/** The layer id a fit pins to, or blank. */
export function PinTargetOf(fit)
{
  return fit.pin?.to || fit.fitTo || '';
}

// The fit as { frame, pin }: its own when it has them, else the older fit read the same way.
function frameAndPin(fit, textBox)
{
  if (fit.pin?.to || FrameSet(fit.frame))
  {
    return {
      frame: fit.frame ?? {},
      pin: fit.pin ?? {},
    };
  }
  const legacy = FrameFromFit(fit, { card: LAYER_FIT.card });
  if (!fit.fitTo)
  {
    return legacy;
  }
  const sides = ResolveSpacing(fit.inset, textBox.spacing, {}, true);

  return {
    frame: legacy.frame,
    pin: {
      to: fit.fitTo,
      edges: sides,
    },
  };
}

/**
 * The layer moved to where its fit puts it.
 * @param {object} layer The layer as resolved so far.
 * @param {object|null} base The layer it is pinned to, resolved the same way, or null.
 * @param {object} fit The fit set for this layer.
 * @param {number} docWidth The card width in layer units.
 * @returns {object} The layer with its new x, y, w and h.
 */
export function FittedLayer(layer, base, fit, docWidth)
{
  const textBox = CurrentTextBox();
  const { frame, pin } = frameAndPin(fit, textBox);
  const card = {
    w: docWidth,
    h: docWidth * LAYER_FIT.card.h / LAYER_FIT.card.w,
  };
  const rect = ResolveFrameRect({
    layer,
    frame,
    pin,
    target: base,
    card,
  });
  if (rect)
  {
    return {
      ...layer,
      ...rect,
    };
  }

  return {
    ...layer,
    ...ExplicitRect(layer, fit, textBox.layerFit.rectKeys ?? CURRENT_KEYS),
  };
}
