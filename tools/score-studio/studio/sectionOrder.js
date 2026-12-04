// Drag the Properties, Art and Sandbox sections into any order. A section's header is the drag
// handle (its own buttons keep working); Alt+Up and Alt+Down on the focused grip move it. The
// order is kept in storage, the draft and project snapshots. The ordering is in
// sectionOrderModel.js and the dragging in sectionDrag.js.
import orderConfig from './sectionOrder.json' with { type: 'json' };
import { state } from './studioState.js';
import { Toast } from './toast.js';
import { SaveDraft } from './draft.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';
import { StudioText } from '../studioText.js';
import { WireSectionDrag } from './sectionDrag.js';
import {
    SECTION_SIZE,
    WireSectionResizers,
} from './sectionResizer.js';
import {
    ContainerElement,
    MoveSection,
    OrderedNames,
    PlaceInOrder,
    SectionName,
    SectionsOf,
} from './sectionOrderModel.js';

function applyContainer(container)
{
    const node = ContainerElement(container);
    if (!node)
    {
        return;
    }
    const present = SectionsOf(node).map(SectionName);
    PlaceInOrder(node, OrderedNames(
        container,
        state.sectionOrder?.[container.id],
        present,
    ));
}

/** Puts every container's sections in the saved order, or the default order. */
export function ApplySectionOrder()
{
    orderConfig.containers.forEach(applyContainer);
}

function persist()
{
    WriteStoredJson(orderConfig.storage, state.sectionOrder);
    SaveDraft({ autoName: false });
}

function saveContainer(container)
{
    const node = ContainerElement(container);
    state.sectionOrder = {
        ...state.sectionOrder,
        [container.id]: SectionsOf(node).map(SectionName),
    };
    persist();
}

/** Restores an order from a draft or snapshot; absent means the stored or default order. */
export function RestoreSectionOrder(saved)
{
    state.sectionOrder = saved && typeof saved === 'object'
        ? saved
        : ReadStoredJson(orderConfig.storage, {});
    ApplySectionOrder();
}

/** Puts every section back in its default order and forgets the saved order. */
export function ResetSectionOrder()
{
    state.sectionOrder = {};
    ApplySectionOrder();
    persist();
    Toast(StudioText(orderConfig.text.reset));
}

function containerOf(section)
{
    const parent = section.parentElement;
    return orderConfig.containers.find(container => ContainerElement(container) === parent);
}

function titleOf(section)
{
    return section.querySelector(orderConfig.titleSelector)?.textContent || SectionName(section);
}

function moveByKey(grip, direction)
{
    const section = grip.closest(orderConfig.sectionSelector);
    const siblings = SectionsOf(section.parentElement);
    const target = siblings[siblings.indexOf(section) + direction];
    if (!target)
    {
        return;
    }
    MoveSection(section, target, direction > 0);
    saveContainer(containerOf(section));
    grip.focus();
    Toast(StudioText(orderConfig.text.moved, { name: titleOf(section) }));
}

/** Adds the draggable headers to every container, then restores the stored order. */
export function Wire()
{
    const hooks = {
        changed: saveContainer,
        moveByKey,
    };
    orderConfig.containers.forEach(container => WireSectionDrag(container, hooks));
    RestoreSectionOrder(null);
    WireSectionResizers({
        read: () => ReadStoredJson(SECTION_SIZE.storage, {}),
        write: heights => WriteStoredJson(SECTION_SIZE.storage, heights),
    });
}
