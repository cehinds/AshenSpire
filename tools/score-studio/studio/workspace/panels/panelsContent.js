// What a pane shows inside its body. Each pane gets an empty body with its own class and a
// data-pane attribute; the area that owns the pane fills it from the paneBodyDrawn hook.
import render from '../config/panelsRender.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { IsSectionPane } from './panelsQueries.js';
import { KindOfSection } from './panelsShared.js';
import { DomTag } from '../../kit/dom.js';

const { classes, bodyClasses, dataKeys } = render;

function addSectionHolder(body)
{
    body.classList.add(classes.cPanel);
    body.append(El(DomTag.Div, `${classes.tiles} ${classes.tilesMode}`));
}

/** Gives a pane's body its class and data-pane, then lets the pane's owner fill it. */
export function FillPaneBody(panels, body, id)
{
    body.dataset[dataKeys.pane] = id;
    if (KindOfSection(id))
    {
        addSectionHolder(body);
    }
    else if (IsSectionPane(panels, id))
    {
        body.classList.add(classes.sectionPaneBody);
    }
    else if (bodyClasses[id])
    {
        body.classList.add(bodyClasses[id]);
    }
    RunPanelsHook(PanelsHooks.paneBodyDrawn, body, id);
}
