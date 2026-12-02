// Drag the inspector's Properties sections into any order. The grip at the left of each section
// header is the drag handle (the header's own buttons keep working); Alt+Up and Alt+Down on the
// focused grip move the section. The order is kept in storage, the draft and project snapshots.
import orderConfig from './sectionOrder.json' with { type: 'json' };
import { state } from './studioState.js';
import { Toast } from './toast.js';
import { SaveDraft } from './draft.js';
import { ReadStoredJson, WriteStoredJson } from './studioEnv.js';
import { StudioText } from '../studioText.js';

const Classes = orderConfig.classes;
const Grip = orderConfig.grip;

function containerElement(container)
{
    return document.getElementById(container.id);
}

function sectionsOf(containerNode)
{
    return [...containerNode.children].filter(node => node.matches(orderConfig.sectionSelector));
}

function nameOf(section)
{
    return section.dataset.section;
}

// Saved names first, then the rest in default order; a name that no longer exists is dropped.
function orderedNames(container, savedNames, present)
{
    const wanted = [
        ...(savedNames || []),
        ...container.defaultOrder,
    ];
    const ordered = [...new Set(wanted)].filter(name => present.includes(name));
    return [
        ...ordered,
        ...present.filter(name => !ordered.includes(name)),
    ];
}

// Sections are put back into the slots they already occupy, so other parts of the pane stay put.
function placeInOrder(containerNode, names)
{
    const sections = sectionsOf(containerNode);
    const byName = new Map(sections.map(section => [nameOf(section), section]));
    const slots = sections.map(section =>
    {
        const slot = document.createComment('');
        section.before(slot);
        return slot;
    });
    names.forEach((name, index) => slots[index].replaceWith(byName.get(name)));
}

function applyContainer(container)
{
    const node = containerElement(container);
    if (!node)
    {
        return;
    }
    const present = sectionsOf(node).map(nameOf);
    placeInOrder(node, orderedNames(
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
    const node = containerElement(container);
    state.sectionOrder = {
        ...state.sectionOrder,
        [container.id]: sectionsOf(node).map(nameOf),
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
    return orderConfig.containers.find(container => container.id === section.parentElement?.id);
}

function moveSection(
    section,
    target,
    after,
)
{
    if (section === target)
    {
        return;
    }
    if (after)
    {
        target.after(section);
        return;
    }
    target.before(section);
}

function titleOf(section)
{
    return section.querySelector(orderConfig.titleSelector)?.textContent || nameOf(section);
}

function moveByKey(grip, direction)
{
    const section = grip.closest(orderConfig.sectionSelector);
    const siblings = sectionsOf(section.parentElement);
    const target = siblings[siblings.indexOf(section) + direction];
    if (!target)
    {
        return;
    }
    moveSection(
        section,
        target,
        direction > 0,
    );
    saveContainer(containerOf(section));
    grip.focus();
    Toast(StudioText(orderConfig.text.moved, { name: titleOf(section) }));
}

function clearDropMarks(containerNode)
{
    containerNode.querySelectorAll(`.${Classes.dropBefore}, .${Classes.dropAfter}`)
        .forEach(node => node.classList.remove(Classes.dropBefore, Classes.dropAfter));
}

function dropTarget(containerNode, event)
{
    const over = event.target.closest?.(orderConfig.sectionSelector);
    if (!over || over.parentElement !== containerNode)
    {
        return null;
    }
    const box = over.getBoundingClientRect();
    return {
        section: over,
        after: event.clientY > box.top + box.height / 2,
    };
}

function dragged(containerNode)
{
    return containerNode.querySelector(`.${Classes.dragging}`);
}

function wireGripDrag(grip)
{
    const section = grip.closest(orderConfig.sectionSelector);
    grip.addEventListener('dragstart', event =>
    {
        event.dataTransfer.setData(orderConfig.dragType, nameOf(section));
        event.dataTransfer.effectAllowed = orderConfig.dragEffect;
        event.dataTransfer.setDragImage(section, 0, 0);
        section.classList.add(Classes.dragging);
    });
    // The grip sits in the header, so a click on it must not fold the section.
    grip.addEventListener('click', event => event.preventDefault());
    grip.addEventListener('dragend', () =>
    {
        section.classList.remove(Classes.dragging);
        clearDropMarks(section.parentElement);
    });
    grip.addEventListener('keydown', event =>
    {
        if (!event.altKey)
        {
            return;
        }
        const direction = {
            [orderConfig.moveKeys.up]: -1,
            [orderConfig.moveKeys.down]: 1,
        }[event.key];
        if (direction)
        {
            event.preventDefault();
            moveByKey(grip, direction);
        }
    });
}

function addGrip(section)
{
    const head = section.querySelector(orderConfig.headSelector);
    if (!head || head.querySelector(`.${Grip.className}`))
    {
        return;
    }
    const grip = document.createElement(Grip.tag);
    grip.className = Grip.className;
    grip.draggable = true;
    grip.tabIndex = Grip.tabIndex;
    grip.setAttribute('role', Grip.role);
    grip.setAttribute('aria-label', StudioText(orderConfig.text.gripLabel));
    grip.title = StudioText(orderConfig.text.gripLabel);
    grip.textContent = Grip.glyph;
    head.prepend(grip);
    wireGripDrag(grip);
}

function wireContainerDrop(container)
{
    const node = containerElement(container);
    if (!node)
    {
        return;
    }
    sectionsOf(node).forEach(addGrip);
    node.addEventListener('dragover', event =>
    {
        const moving = dragged(node);
        const target = moving && dropTarget(node, event);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        clearDropMarks(node);
        target.section.classList.add(target.after
            ? Classes.dropAfter
            : Classes.dropBefore);
    });
    node.addEventListener('drop', event =>
    {
        const moving = dragged(node);
        const target = moving && dropTarget(node, event);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        clearDropMarks(node);
        moveSection(
            moving,
            target.section,
            target.after,
        );
        saveContainer(container);
    });
}

/** Adds the grips and drop handling to every container, then restores the stored order. */
export function Wire()
{
    orderConfig.containers.forEach(wireContainerDrop);
    RestoreSectionOrder(null);
}
