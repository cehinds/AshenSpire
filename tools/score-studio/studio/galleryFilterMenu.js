// The funnel button and its popover: sort order, kind checkboxes, the old filters dialog and
// Clear all filters. The popover is built when it opens, so a render never rebuilds it.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent, KeyName } from './kit/dom.js';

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

function menuButton(label, selected, onPick, meta = '')
{
    const button = node(dom.button, css.menuItem);
    button.type = dom.buttonType;
    button.classList.toggle(css.selected, selected);
    button.append(node(dom.span, '', label));
    if (meta)
    {
        button.append(node(dom.span, css.menuMeta, meta));
    }
    button.addEventListener(DomEvent.Click, onPick);
    return button;
}

function kindCheckbox(option, checked, onToggle)
{
    const label = node(dom.label, css.menuCheck);
    const box = document.createElement(dom.input);
    box.type = dom.checkbox;
    box.checked = checked;
    box.addEventListener(DomEvent.Change, () => onToggle(option.id, box.checked));
    label.append(
        box,
        node(dom.span, '', option.label),
    );
    return label;
}

function choiceSection(headKey, rows, selectedId, onPick)
{
    return [
        node(dom.div, css.menuHead, StudioText(headKey)),
        ...rows.map(row => menuButton(
            row.label,
            row.id === selectedId,
            () => onPick(row.id),
            row.meta,
        )),
        node(dom.div, css.menuSep, ''),
    ];
}

function sortSection(model)
{
    return [
        node(dom.div, css.menuHead, StudioText(textKeys.sortHead)),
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
        node(dom.div, css.menuSep, ''),
        node(dom.div, css.menuHead, StudioText(textKeys.kindHead)),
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
        node(dom.div, css.menuSep, ''),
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
    const wrap = node(dom.div, css.filterWrap);
    const button = node(dom.button, css.filterButton);
    button.type = dom.buttonType;
    button.title = StudioText(textKeys.filterTitle);
    button.setAttribute(dom.ariaLabel, StudioText(textKeys.filterTitle));
    button.setAttribute(dom.ariaHasPopup, dom.menuPopup);
    button.setAttribute(dom.ariaExpanded, String(false));
    const badge = node(dom.span, css.filterCount);
    badge.hidden = true;
    button.append(
        node(dom.span, '', StudioText(textKeys.filterWord)),
        badge,
        node(dom.span, css.caret, filterCaret),
    );
    wrap.append(button);
    let menu = null;
    const close = () =>
    {
        menu?.remove();
        menu = null;
        button.setAttribute(dom.ariaExpanded, String(false));
    };
    const open = () =>
    {
        menu = node(dom.div, css.menu);
        menu.append(
            ...choiceSection(
                textKeys.typeLabel,
                model.typeOptions(),
                model.currentType(),
                model.pickType,
            ),
            ...choiceSection(
                textKeys.classLabel,
                model.classOptions(),
                model.currentClass(),
                model.pickClass,
            ),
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
        button.setAttribute(dom.ariaExpanded, String(true));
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
    document.addEventListener(dom.pointerDown, (event) =>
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
