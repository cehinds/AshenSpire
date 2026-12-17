// A pane's sections as elements: a section is a label plus every sibling after it up to the
// next label. Finding them, putting them in the saved order, and where the drop line goes.
import sections from '../config/sections.json' with { type: 'json' };
import { Pixels } from '../kit/el.js';
import { ONE, ZERO } from './panelsShared.js';
import { SectionsChanged } from './panelsSectionsHost.js';
import {
    MoveEntry,
    OrderKey,
    SectionName,
    SectionRank,
    GetSectionOrder,
    SetSectionOrder,
} from './panelsSectionsModel.js';

const { selectors, attributes } = sections;
const HALF = 2;

/** The name of the section a label starts: the one it declares, else its text. */
export function NameOf(label)
{
    const declared = label.dataset?.[attributes.nameData];
    return SectionName(declared ?? label.textContent);
}

/** Every section of the parent: { label, items }. */
export function SectionGroups(parent)
{
    const groups = [];
    [...parent.children].forEach((child) =>
    {
        if (child.matches(selectors.label))
        {
            groups.push({ label: child, items: [] });
            return;
        }
        if (groups.length > ZERO)
        {
            groups[groups.length - ONE].items.push(child);
        }
    });
    return groups;
}

/** The group a label starts, or undefined. */
export function GroupOfLabel(label)
{
    return SectionGroups(label.parentElement).find((group) => group.label === label);
}

/** Removes a section's label and everything under it. */
export function RemoveSectionGroup(label)
{
    const group = GroupOfLabel(label);
    const nodes = group
        ? [label, ...group.items]
        : [label];
    nodes.forEach((node) => node.remove());
}

function appendGroups(parent, groups)
{
    groups.forEach((group) => parent.append(group.label, ...group.items));
}

/** Sorts the parent's sections into the order saved for this pane, and keys the parent. */
export function ApplySectionOrder(parent, paneId)
{
    const groups = SectionGroups(parent);
    if (groups.length < sections.orderKey.minSections)
    {
        return;
    }
    const key = OrderKey(paneId, groups.map((group) => NameOf(group.label)));
    parent.dataset[attributes.orderKey] = key;
    const order = GetSectionOrder(key);
    if (!order)
    {
        return;
    }
    const rankOf = (group) => SectionRank(order, NameOf(group.label));
    appendGroups(parent, [...groups].sort((first, second) => rankOf(first) - rankOf(second)));
}

/** The drop slot (0 to groups) for a pointer's height, and the groups it was found among. */
export function SectionSlotAt(parent, pointerY)
{
    const groups = SectionGroups(parent);
    const found = groups.findIndex((group) =>
    {
        const box = group.label.getBoundingClientRect();
        return pointerY < box.top + box.height / HALF;
    });
    return {
        groups,
        slot: found < ZERO
            ? groups.length
            : found,
    };
}

/** Moves the drop line to the slot: above that section, or under the last one. */
export function PlaceSectionLine(line, parent, groups, slot)
{
    const box = parent.getBoundingClientRect();
    const after = slot >= groups.length;
    const anchor = after
        ? groups[groups.length - ONE]
        : groups[slot];
    const last = anchor.items[anchor.items.length - ONE] || anchor.label;
    const top = after
        ? last.getBoundingClientRect().bottom
        : anchor.label.getBoundingClientRect().top;
    line.style.left = Pixels(box.left);
    line.style.width = Pixels(box.width);
    line.style.top = Pixels(top - sections.dropLine.overlapPx);
}

/** Drops the label's section at the slot, keeps the order for the pane and tells the page. */
export function DropSection(label, parent, slot)
{
    const groups = SectionGroups(parent);
    const from = groups.findIndex((group) => group.label === label);
    const moved = MoveEntry(groups, from, slot);
    appendGroups(parent, moved);
    const key = parent.dataset[attributes.orderKey];
    if (key)
    {
        SetSectionOrder(key, moved.map((group) => NameOf(group.label)));
    }
    SectionsChanged();
}
