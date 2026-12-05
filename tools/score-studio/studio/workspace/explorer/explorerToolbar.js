// The Solution Explorer's tool row: the search box, the filter buttons, Collapse All and New. The
// buttons only flip the state they are given and ask the view to draw again.
import explorer from '../config/explorer.json' with { type: 'json' };
import actions from '../config/explorerActions.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { OpenNewMenu } from './explorerMenu.js';

const { tags, classes, glyphs, attributes } = explorer;
const TEXT_ROOT = 'workspaceExplorer';
const PRESSED = 'aria-pressed';
const TIP_SEPARATOR = ' · ';

function words(name)
{
    return StudioText(`${TEXT_ROOT}.${name}`);
}

function iconButton(glyph, tip)
{
    const button = El(tags.button, classes.iconControl, glyph);
    button.title = tip;
    return button;
}

function disabledButton(glyph, tipName)
{
    const button = iconButton(glyph, `${words(`explorer.${tipName}`)}${TIP_SEPARATOR}${
        StudioText(kit.textKeys.notWired)}`);
    button.disabled = true;
    return button;
}

function filterButton(spec, filters, change)
{
    const button = iconButton(spec.glyph, words(spec.tipKey));
    const isOn = Boolean(filters[spec.id]);
    button.classList.toggle(classes.on, isOn);
    button.setAttribute(PRESSED, String(isOn));
    button.addEventListener(DomEvent.Click, () => change(spec.id, !isOn));
    return button;
}

function searchBox(filters, change)
{
    const search = El(tags.input, classes.control);
    search.placeholder = words('explorer.search');
    search.setAttribute(attributes.ariaLabel, words('explorer.searchLabel'));
    search.value = filters.query;
    search.addEventListener(DomEvent.Input, () => change('query', search.value));
    return search;
}

function newButton(hooks)
{
    const button = iconButton(glyphs.newFile, words('explorer.newFileTip'));
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        OpenNewMenu(button, hooks);
    });
    return button;
}

/**
 * The tool row. view: { filters, change(name, value), collapseAll(), hooks }. The search box
 * changes the query and keeps its focus because the list, not the row, draws again.
 */
export function BuildExplorerTools(view)
{
    const bar = El(tags.div, classes.tools);
    const collapse = iconButton(glyphs.collapse, words('explorer.collapseTip'));
    collapse.addEventListener(DomEvent.Click, view.collapseAll);
    bar.append(
        searchBox(view.filters, view.change),
        disabledButton(glyphs.favorites, 'favoritesTip'),
        ...actions.filters.buttons.map((spec) => filterButton(spec, view.filters, view.change)),
        collapse,
        newButton(view.hooks),
    );
    return bar;
}
