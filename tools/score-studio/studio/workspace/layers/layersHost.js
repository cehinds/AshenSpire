// Keeps the Layers section at the top of the Game rules view, above the part panel, while that
// view is drawn. It is a section that folds; its body is the same panel the Inspector shows.
import config from './layers.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { InspectedCard } from '../inspector/inspectorState.js';
import { MountLayers } from './layersController.js';

const { host: hostConfig, classes, words, places } = config;

function section(card)
{
    const node = El(hostConfig.tag, classes.host);
    node.open = hostConfig.open;
    const body = El(DomTag.Div, classes.hostBody);
    body.append(MountLayers(card, places.rules));
    node.append(El(hostConfig.titleTag, undefined, words.title), body);
    return node;
}

function mountIn(host)
{
    const editor = host.querySelector(hostConfig.editor);
    const anchor = editor?.querySelector(hostConfig.anchor);
    const card = InspectedCard();
    if (!anchor || !card || editor.querySelector(`.${classes.host}`))
    {
        return;
    }
    anchor.before(section(card));
}

/** Mounts the section when the Game rules panel draws, and again each time it is redrawn. */
export function InstallLayersHost()
{
    const host = document.getElementById(hostConfig.id);
    if (!host)
    {
        const waiting = new MutationObserver(() =>
        {
            if (document.getElementById(hostConfig.id))
            {
                waiting.disconnect();
                InstallLayersHost();
            }
        });
        waiting.observe(document.body, {
            childList: true,
            subtree: true,
        });
        return;
    }
    new MutationObserver(() => mountIn(host)).observe(host, {
        childList: true,
        subtree: true,
    });
    mountIn(host);
}
