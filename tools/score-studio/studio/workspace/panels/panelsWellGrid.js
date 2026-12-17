// The gallery in the well: its sections (Loadouts, Decks, Cards, Equipment) as nodes with a head
// and an empty tile holder. The gallery area fills the holders from the wellDrawn hook.
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindFold } from '../kit/fold.js';
import { FillSectionHost } from '../gallery/galleryGrid.js';
import { InstallGallery } from '../gallery/galleryInstall.js';
import { ApplyGalleryLayout } from '../gallery/galleryLayout.js';
import { El } from '../kit/el.js';
import { ActiveTabOf, TitleOf } from './panelsContext.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { RenderNode } from './panelsNode.js';
import { IsTabGroup } from './panelsQueries.js';
import { KindOfSection } from './panelsShared.js';
import { GetPanels } from './panelsStore.js';
import { DocTabs } from './panelsTabs.js';
import { DomTag } from '../../kit/dom.js';

const { classes, dataKeys, foldKeys } = render;
const EMPTY_COUNT = '0';

function sectionHead(title)
{
    const head = El(DomTag.Div, `${classes.sectionHead} ${classes.cHead}`);
    head.append(El(DomTag.Span, '', title), El(DomTag.Span, classes.count, EMPTY_COUNT));
    head.title = StudioText('workspacePanels.tips.sectionHead');
    return head;
}

function sectionNode(panels, id)
{
    const node = El(DomTag.Section, `${classes.node} ${classes.cSection}`);
    node.dataset[dataKeys.node] = id;
    const title = TitleOf(panels, id);
    const head = sectionHead(title);
    const tiles = El(DomTag.Div, `${classes.tiles} ${classes.tilesMode}`);
    node.append(head, tiles);
    BindFold(head, [tiles], `${foldKeys.gridPrefix}${title}`);
    FillSectionHost(node, KindOfSection(id));
    RunPanelsHook(PanelsHooks.nodeDrawn, node, id, head);
    return node;
}

function centerGroup(panels, id)
{
    const node = El(DomTag.Section, `${classes.node} ${classes.tabGroupNode}`);
    node.dataset[dataKeys.node] = id;
    const inner = centerItem(panels, ActiveTabOf(panels, id));
    if (inner)
    {
        node.append(inner);
    }
    node.append(DocTabs(id));
    RunPanelsHook(PanelsHooks.nodeDrawn, node, id, null);
    return node;
}

function centerItem(panels, id)
{
    if (IsTabGroup(panels, id))
    {
        return centerGroup(panels, id);
    }
    return KindOfSection(id)
        ? sectionNode(panels, id)
        : RenderNode(id);
}

/** Fills the gallery grid with one node per item of the center dock. */
export function FillGalleryGrid(grid)
{
    InstallGallery();
    const panels = GetPanels();
    grid.replaceChildren();
    panels.zones.center.forEach((id) =>
    {
        const item = centerItem(panels, id);
        if (item)
        {
            grid.append(item);
        }
    });
    ApplyGalleryLayout(grid);
}
