import manifest from './activity.json' with { type: 'json' };
import { DomTag } from '../../../studio/kit/dom.js';

function observe({ root, settings })
{
    const title = document.createElement(DomTag.Strong);
    title.textContent = settings.title;
    const list = document.createElement(DomTag.UnorderedList);
    root.append(title, list);
    return message =>
    {
        const row = document.createElement(DomTag.ListItem);
        row.textContent = message;
        list.prepend(row);
        while (list.children.length > settings.limit)
        {
            list.lastChild.remove();
        }
    };
}

export const packages = [{ manifest, observe }];
