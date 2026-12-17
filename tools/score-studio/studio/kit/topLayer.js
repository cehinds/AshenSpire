// Puts a floating node in the browser's top layer, so no panel or stacking context can cover it.
import config from './topLayer.json' with { type: 'json' };

function supportsTopLayer(node)
{
    return typeof node.showPopover === config.functionType;
}

/** Raises `node` above everything; raising again moves it above anything raised since. */
export function RaiseToTopLayer(node)
{
    if (!supportsTopLayer(node))
    {
        return;
    }
    if (!node.hasAttribute(config.popoverAttribute))
    {
        node.setAttribute(config.popoverAttribute, config.manualMode);
        Object.assign(node.style, config.resetStyle);
    }
    LowerFromTopLayer(node);
    node.showPopover();
}

/** Takes `node` out of the top layer; harmless when it is not there. */
export function LowerFromTopLayer(node)
{
    if (supportsTopLayer(node) && node.matches(config.openSelector))
    {
        node.hidePopover();
    }
}
