// The ordering of a container's sections: which sections it holds, the saved order with the
// default order behind it, and putting the sections into an order. DOM and data only, no
// storage and no listeners, so it can be tested on its own.
import orderConfig from './sectionOrder.json' with { type: 'json' };

/** The element of a container from sectionOrder.json: by id, else by selector. */
export function ContainerElement(container)
{
    return container.id && !container.selector
        ? document.getElementById(container.id)
        : document.querySelector(container.selector);
}

/** The sections that are direct children of a container node, in page order. */
export function SectionsOf(containerNode)
{
    return [...containerNode.children].filter(node => node.matches(orderConfig.sectionSelector));
}

export function SectionName(section)
{
    return section.dataset.section;
}

// Saved names first, then the rest in default order; a name that no longer exists is dropped.
export function OrderedNames(container, savedNames, present)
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

// Sections go back into the slots they already occupy, so other parts of the pane stay put.
export function PlaceInOrder(containerNode, names)
{
    const sections = SectionsOf(containerNode);
    const byName = new Map(sections.map(section => [SectionName(section), section]));
    const slots = sections.map(section =>
    {
        const slot = document.createTextNode('');
        section.before(slot);
        return slot;
    });
    names.forEach((name, index) => slots[index].replaceWith(byName.get(name)));
}

/** Moves `section` next to `target`, after it or before it. */
export function MoveSection(section, target, after)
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
