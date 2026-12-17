// The small parts of the gallery toolbar row beside its pickers: the spacer, the undo and redo
// group, the shown-count text and the slot the embedded tools fill. Their order is in the JSON.
import toolbarConfig from './galleryToolbarConfig.js';
import { StudioText } from '../studioText.js';
import { PluralStudioText } from './kit/plural.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    dom,
    history,
    parts,
    sorts,
    defaultSort,
    textKeys,
} = toolbarConfig;

function classed(tag, classNames)
{
    const created = document.createElement(tag);
    created.classList.add(...classNames.split(dom.classSeparator));
    return created;
}

/** The flexible gap that pushes the controls after it to the right edge. */
export function BuildSpacer()
{
    return classed(DomTag.Span, parts.spacer);
}

/** The empty slot the embedded tools put their icon groups in. */
export function BuildToolsSlot()
{
    return classed(DomTag.Span, parts.tools);
}

function mirrorState(button, source)
{
    const sync = () =>
    {
        button.disabled = Boolean(source?.disabled);
    };
    sync();
    if (!source)
    {
        return;
    }
    new MutationObserver(sync).observe(
        source,
        {
            attributeFilter: [DomAttr.disabled],
        },
    );
}

function historyButton(spec)
{
    const source = document.getElementById(spec.sourceId);
    const button = classed(DomTag.Button, history.button);
    button.type = InputType.button;
    button.textContent = StudioText(spec.glyphKey);
    const title = StudioText(spec.titleKey);
    button.setAttribute(DomAttr.title, title);
    button.setAttribute(DomAttr.ariaLabel, title);
    button.addEventListener(DomEvent.Click, () => source?.click());
    mirrorState(button, source);
    return button;
}

/** Undo and redo, one button each; they press the top bar's and copy its enabled state. */
export function BuildHistoryGroup()
{
    const group = classed(DomTag.Span, history.group);
    group.append(...history.buttons.map(historyButton));
    return group;
}

/** The shown-count node; update it with SetCountText. */
export function BuildCount()
{
    return classed(DomTag.Span, parts.count);
}

function sortLabel(sortId)
{
    const sort = sorts.find(candidate => candidate.id === sortId);
    return StudioText(sort.labelKey);
}

/** "14 items" in the default order, "14 items · ordered by Name" under another sort. */
export function SetCountText(countNode, shown, sortId)
{
    const items = PluralStudioText(textKeys.countItems, shown);
    countNode.textContent = sortId === defaultSort
        ? items
        : StudioText(
            textKeys.countSorted,
            {
                count: items,
                sort: sortLabel(sortId),
            },
        );
}
