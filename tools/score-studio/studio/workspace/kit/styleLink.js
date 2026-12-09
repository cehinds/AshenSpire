// Adds a kit stylesheet to the page once, by its file name beside the module that asks.
import config from './styleLink.json' with { type: 'json' };
import { FillTemplate } from '../../../../../src/model/textTemplate.js';

/** Loads `fileName` (next to `moduleUrl`) the first time it is asked for. */
export function EnsureStyles(moduleUrl, fileName)
{
    const href = String(new URL(fileName, moduleUrl));
    const selector = FillTemplate(config.hrefSelector, {
        tag: config.tag,
        href,
    });
    if (document.head.querySelector(selector))
    {
        return;
    }
    const link = document.createElement(config.tag);
    link.rel = config.rel;
    link.href = href;
    document.head.append(link);
}
