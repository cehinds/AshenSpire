// Every titled section inside every pane folds on its label and drags to a new place in its
// pane; out of its pane it tears off into a pane of its own (the mockup's section behaviour).
//
// API for the areas that draw sections
//   InstallPanelsSections()              registers the handlers on the panels hooks
//   BindSections(container, paneId, options)
//                                        makes the container's section labels fold, reorder and
//                                        tear off; safe to call again, a bound label is skipped
//   FoldPropsSection(label, targets, id) folds a whole card section pane
//   ConfigureSections(changes)           the page hooks (panelsSectionsHost.js)
//   SectionSplitter(id, node, options)   the line that sizes a card section (panelsSectionsSize.js)
import sections from '../config/sections.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindFold } from '../kit/fold.js';
import { ConfigureKit } from '../kit/kitHost.js';
import { PanelsHooks, OnPanelsHook } from './panelsHooks.js';
import { BindSectionDrag } from './panelsSectionsDrag.js';
import {
    ApplySectionOrder,
    GroupOfLabel,
    NameOf,
    RemoveSectionGroup,
} from './panelsSectionsDom.js';
import { StartPanelDrag } from './panelsDrag.js';
import { SectionsUiChanged } from './panelsPersist.js';
import { ConfigureSections, ViewOf } from './panelsSectionsHost.js';
import { CanTearOff, IsTornOff } from './panelsSectionsModel.js';
import { FillSectionPane, HostTitle, ShowTearOffMenu } from './panelsSectionsTearOff.js';
import { EnhancePartitions } from './panelsPartitions.js';
import { IsSectionPane } from './panelsQueries.js';
import { ZERO } from './panelsShared.js';
import { GetPanels, IsFolded, SetFolded } from './panelsStore.js';
import { DomAttr, DomEvent } from '../../kit/dom.js';

const { selectors, attributes, classes, flag, foldKeys, textPrefix, textKeys } = sections;
const UNBOUND_IN_CONTAINER = selectors.labelList
    .map((selector) => selector + attributes.unbound)
    .join(', ');

/** A Set-shaped view of the store's fold keys, so the kit's folds are the store's. */
export function StoreFoldedKeys()
{
    return {
        has: (key) => IsFolded(key),
        add: (key) => SetFolded(key, true),
        delete: (key) => SetFolded(key, false),
    };
}

/** The fold key of a section inside a pane. */
export function SubFoldKey(paneId, name)
{
    return foldKeys.sub + paneId + foldKeys.separator + name;
}

/** Folds a whole card section pane on its label. */
export function FoldPropsSection(label, targets, paneId)
{
    return BindFold(label, targets, foldKeys.props + paneId);
}

function labelTitle(paneId)
{
    if (!CanTearOff(GetPanels(), paneId))
    {
        return StudioText(textPrefix + textKeys.foldOnly);
    }
    return StudioText(textPrefix + textKeys.tearable, { pane: HostTitle(paneId) });
}

function bindSectionMenu(label, paneId)
{
    label.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        const name = NameOf(label);
        ShowTearOffMenu(label, { host: paneId, name }, name);
    });
}

function enhanceSection(label, paneId)
{
    const group = GroupOfLabel(label);
    if (!group || group.items.length === ZERO)
    {
        return;
    }
    BindFold(label, group.items, SubFoldKey(paneId, NameOf(label)));
    if (label.dataset[attributes.partHandle])
    {
        return;
    }
    label.classList.add(classes.subLabel);
    label.title = labelTitle(paneId);
    BindSectionDrag(label, paneId);
    if (CanTearOff(GetPanels(), paneId))
    {
        bindSectionMenu(label, paneId);
    }
}

function isSkipped(label)
{
    const skipped = label.closest(selectors.skip);
    return Boolean(skipped) || label.getAttribute(DomAttr.role) === attributes.roleButton;
}

function bindLabels(labels, paneId)
{
    const ordered = new Set();
    labels.forEach((label) =>
    {
        label.dataset[attributes.bound] = flag;
        if (isSkipped(label))
        {
            return;
        }
        if (IsTornOff(GetPanels(), paneId, NameOf(label), ViewOf(paneId)))
        {
            RemoveSectionGroup(label);
            return;
        }
        if (!ordered.has(label.parentElement))
        {
            ApplySectionOrder(label.parentElement, paneId);
            ordered.add(label.parentElement);
        }
        enhanceSection(label, paneId);
    });
}

/**
 * Makes the section labels under the container fold, reorder and tear off, as the pane
 * `paneId`'s own. options.selector overrides which labels are found.
 */
export function BindSections(container, paneId, options = {})
{
    const selector = options.selector || UNBOUND_IN_CONTAINER;
    bindLabels([...container.querySelectorAll(selector)], paneId);
}

function onPaneBodyDrawn(body, paneId)
{
    if (IsSectionPane(GetPanels(), paneId))
    {
        FillSectionPane(body, paneId);
    }
    BindSections(body, paneId);
}

function onPanelsDrawn(frame)
{
    EnhancePartitions(frame);
}

/** Registers the section and partition handlers; returns the function that removes them. */
export function InstallPanelsSections()
{
    ConfigureKit({ foldedKeys: StoreFoldedKeys() });
    ConfigureSections({
        startPaneDrag: StartPanelDrag,
        onChange: SectionsUiChanged,
    });
    const removers = [
        OnPanelsHook(PanelsHooks.paneBodyDrawn, onPaneBodyDrawn),
        OnPanelsHook(PanelsHooks.panelsDrawn, onPanelsDrawn),
    ];
    return () => removers.forEach((remove) => remove());
}

export {
    ConfigureSections,
    RegisterHostRenderer,
} from './panelsSectionsHost.js';
export { SectionSplitter } from './panelsSectionsSize.js';
