// The funnel button and its popover: sort order, kind checkboxes, the old filters dialog and
// Clear all filters. The popover is built when it opens, so a render never rebuilds it.
import toolbarConfig from './galleryToolbarConfig.js';
import { StudioText } from '../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './kit/dom.js';

const {
    css,
    dom,
    filterCaret,
    textKeys,
} = toolbarConfig;

function node(tag, className, text = '')
{
    const created = document.createElement(tag);
    created.className = className;
    created.textContent = text;
    return created;
}

function menuButton(label, selected, onPick)
{
    const button = node(DomTag.Button, css.menuItem);
    button.type = InputType.button;
    button.classList.toggle(css.selected, selected);
    button.append(node(DomTag.Span, '', label));
    button.addEventListener(DomEvent.Click, onPick);
    return button;
}

function kindCheckbox(option, checked, onToggle)
{
    const label = node(DomTag.Label, css.menuCheck);
    const box = document.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.checked = checked;
    box.addEventListener(DomEvent.Change, () => onToggle(option.id, box.checked));
    label.append(
        box,
        node(DomTag.Span, '', option.label),
    );
    return label;
}

function sortSection(model)
{
    return [
        node(DomTag.Div, css.menuHead, StudioText(textKeys.sortHead)),
        ...toolbarConfig.sorts.map(sort => menuButton(
            StudioText(sort.labelKey),
            model.view.sort === sort.id,
            () => model.setSort(sort.id),
        )),
    ];
}

function kindSection(model)
{
    const options = model.kindOptions();
    if (!options.length)
    {
        return [];
    }
    return [
        node(DomTag.Div, css.menuSep, ''),
        node(DomTag.Div, css.menuHead, StudioText(textKeys.kindHead)),
        ...options.map(option => kindCheckbox(
            option,
            model.view.kinds.has(option.id),
            model.toggleKind,
        )),
    ];
}

function footerSection(model)
{
    return [
        node(DomTag.Div, css.menuSep, ''),
        menuButton(StudioText(textKeys.moreFilters), false, model.openMoreFilters),
        menuButton(StudioText(textKeys.clearFilters), false, model.clearAll),
    ];
}

/**
 * Builds the funnel for one gallery. model: view, kindOptions(), setSort(id), toggleKind(id, on),
 * openMoreFilters(), clearAll() and badgeCount(); each choice should call update() afterwards.
 */
export function CreateFilterMenu(model)
{
    const wrap = node(DomTag.Div, css.filterWrap);
    const button = node(DomTag.Button, css.filterButton);
    button.type = InputType.button;
    button.title = StudioText(textKeys.filterTitle);
    button.setAttribute(DomAttr.ariaLabel, StudioText(textKeys.filterTitle));
    button.setAttribute(DomAttr.ariaHasPopup, dom.menuPopup);
    button.setAttribute(DomAttr.ariaExpanded, String(false));
    const badge = node(DomTag.Span, css.filterCount);
    badge.hidden = true;
    button.append(
        node(DomTag.Span, '', StudioText(textKeys.filterWord)),
        badge,
        node(DomTag.Span, css.caret, filterCaret),
    );
    wrap.append(button);
    let menu = null;
    const close = () =>
    {
        menu?.remove();
        menu = null;
        button.setAttribute(DomAttr.ariaExpanded, String(false));
    };
    const open = () =>
    {
        menu = node(DomTag.Div, css.menu);
        menu.append(
            ...sortSection(model),
            ...kindSection(model),
            ...footerSection({
                ...model,
                openMoreFilters: () =>
                {
                    close();
                    model.openMoreFilters();
                },
                clearAll: () =>
                {
                    model.clearAll();
                    close();
                },
            }),
        );
        wrap.append(menu);
        button.setAttribute(DomAttr.ariaExpanded, String(true));
    };
    button.addEventListener(DomEvent.Click, () =>
    {
        const wasOpen = Boolean(menu);
        close();
        if (!wasOpen)
        {
            open();
        }
    });
    document.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (menu && !wrap.contains(event.target))
        {
            close();
        }
    });
    wrap.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            close();
            button.focus();
        }
    });
    return {
        node: wrap,
        /** Shows the count on the funnel and keeps an open popover in step with the view. */
        update()
        {
            const count = model.badgeCount();
            badge.hidden = count === 0;
            badge.textContent = String(count);
            button.classList.toggle(css.hasFilters, count > 0);
            if (menu)
            {
                close();
                open();
            }
        },
        close,
    };
}
