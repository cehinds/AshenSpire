import { DomTag } from '../studio/kit/dom.js';
import config from './workshop.json' with { type: 'json' };

export function Parts()
{
    return Object.fromEntries([...document.querySelectorAll(config.selectors.nodes)]
        .map(node => [node.id, node]));
}

export function El(tag, style = '', text)
{
    const element = document.createElement(tag);
    if (style)
    {
        element.className = style;
    }
    if (text !== undefined)
    {
        element.textContent = text;
    }
    return element;
}

export function Button(text, style, action)
{
    const button = El(DomTag.Button, style, text);
    button.onclick = action;
    return button;
}

export function LoadStyles(host)
{
    for (const url of host.styles)
    {
        if ([...document.styleSheets].some(sheet => sheet.href === url.href))
        {
            continue;
        }
        const link = El(config.selectors.styles);
        link.rel = config.selectors.rel;
        link.href = url.href;
        document.head.append(link);
    }
}
