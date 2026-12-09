// One combobox for the whole kit: a text box over a searchable, grouped list that also keeps free
// text. A typed value outside the list shows a "new" cue; a rejected one shows a red border.
// The list is drawn inside the box's open dialog so it sits above a modal. Words and classes are
// in comboBox.json.
import config from './comboBox.json' with { type: 'json' };
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { El } from './el.js';
import { EnsureStyles } from './styleLink.js';

const { classes, words } = config;
const FIRST = 0;
const STEP = 1;
const NO_ROW = -1;

function joined(...names)
{
    return names.filter(Boolean).join(config.classSeparator);
}

function matches(choice, query)
{
    if (!query)
    {
        return true;
    }
    const haystack = [choice.label, choice.value, choice.hint, choice.group].join(' ');
    return haystack.toLowerCase().includes(query);
}

function optionNode(choice, query)
{
    const row = El(DomTag.Div, classes.option);
    if (choice.thumbUrl)
    {
        const thumb = El(DomTag.Image, classes.thumb);
        thumb.src = choice.thumbUrl;
        thumb.alt = '';
        row.append(thumb);
    }
    row.append(
        El(DomTag.Span, classes.label, choice.label ?? choice.value),
        El(DomTag.Span, classes.hint, choice.hint ?? ''),
    );
    row.title = [choice.label, choice.value].filter(Boolean).join(' - ');
    return row;
}

/**
 * `choices` is a list or a function giving one ({ value, label, hint, group, thumbUrl }).
 * `exclude()` gives values to leave out; `problemOf(text)` gives a reason a text is rejected;
 * `onCommit(text, { isNew })` runs when a value is picked or Enter is pressed; `onText(text)` on
 * every edit. `leading` is a node drawn at the box's left (an icon preview).
 */
export function ComboBox({
    choices,
    placeholder = '',
    value = '',
    exclude = () => [],
    problemOf = () => null,
    onCommit = () => undefined,
    onText = () => undefined,
    leading = null,
    clearOnCommit = false,
    allowNew = true,
    extra = [],
})
{
    EnsureStyles(import.meta.url, config.stylesheet);
    const root = El(DomTag.Div, classes.root);
    const input = El(DomTag.Input, classes.input);
    input.type = config.inputType;
    input.placeholder = placeholder;
    input.value = value;
    input.setAttribute('role', config.ariaRole);
    const cue = El(DomTag.Span, classes.cue, words.newTag);
    cue.title = words.newTip;
    root.append(...[leading && El(DomTag.Span, classes.leading, undefined), input, cue, ...extra]
        .filter(Boolean));
    if (leading)
    {
        root.firstChild.append(leading);
    }
    const state = {
        list: null,
        rows: [],
        active: NO_ROW,
    };
    const all = () =>
    {
        const given = typeof choices === 'function'
            ? choices()
            : choices;
        const hidden = new Set(exclude());
        return given.filter((choice) => !hidden.has(choice.value));
    };
    const isKnown = (text) => all().some((choice) => choice.value === text);
    const syncCue = () =>
    {
        const text = input.value.trim();
        const problem = problemOf(text);
        const isNew = allowNew && text !== '' && !isKnown(text) && !problem;
        cue.hidden = !isNew;
        root.classList.toggle(classes.isNew, isNew);
        root.classList.toggle(classes.isInvalid, Boolean(problem));
        root.title = problem ?? '';
        input.setAttribute(config.ariaInvalid, String(Boolean(problem)));
    };
    const close = () =>
    {
        state.list?.remove();
        state.list = null;
        input.setAttribute(config.ariaExpanded, 'false');
        root.classList.remove(classes.isOpen);
    };
    const commit = (text) =>
    {
        const clean = text.trim();
        if (!clean || problemOf(clean) || (!allowNew && !isKnown(clean)))
        {
            return;
        }
        const isNew = !isKnown(clean);
        input.value = clearOnCommit
            ? ''
            : clean;
        close();
        syncCue();
        onCommit(clean, { isNew });
    };
    const setActive = (index) =>
    {
        state.rows.forEach((row, at) => row.node.classList.toggle(classes.active, at === index));
        state.active = index;
        state.rows[index]?.node.scrollIntoView?.({ block: 'nearest' });
    };
    const place = () =>
    {
        const box = root.getBoundingClientRect();
        const { style } = state.list;
        style.position = config.positionStyle.position;
        style.zIndex = config.positionStyle.zIndex;
        style.left = `${box.left}${config.pixelUnit}`;
        style.width = `${box.width}${config.pixelUnit}`;
        style.top = `${box.bottom + config.listGap}${config.pixelUnit}`;
        style.maxHeight = `${config.listMaxHeight}${config.pixelUnit}`;
    };
    const open = () =>
    {
        const query = input.value.trim().toLowerCase();
        const shown = all().filter((choice) => matches(choice, query));
        state.list?.remove();
        state.list = El(DomTag.Div, classes.list);
        state.rows = [];
        let group = null;
        for (const choice of shown)
        {
            if (choice.group && choice.group !== group)
            {
                group = choice.group;
                state.list.append(El(DomTag.Div, classes.head, group));
            }
            const node = optionNode(choice, query);
            node.addEventListener(DomEvent.MouseDown, (event) =>
            {
                event.preventDefault();
                commit(choice.value);
            });
            state.rows.push({ node, choice });
            state.list.append(node);
        }
        if (!shown.length)
        {
            state.list.append(El(DomTag.Div, classes.empty, words.noMatches));
        }
        (root.closest(config.dialogSelector) ?? document.body).append(state.list);
        place();
        input.setAttribute(config.ariaExpanded, 'true');
        root.classList.add(classes.isOpen);
        setActive(NO_ROW);
    };
    input.addEventListener(DomEvent.Input, () =>
    {
        syncCue();
        onText(input.value);
        open();
    });
    input.addEventListener(DomEvent.Focus, open);
    input.addEventListener(DomEvent.Blur, close);
    input.addEventListener(DomEvent.MouseDown, () =>
    {
        if (!state.list)
        {
            queueMicrotask(open);
        }
    });
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const move = {
            [KeyName.ArrowDown]: STEP,
            [KeyName.ArrowUp]: -STEP,
        }[event.key];
        if (move && state.list)
        {
            event.preventDefault();
            const count = state.rows.length;
            const from = state.active === NO_ROW
                ? (move > FIRST ? NO_ROW : count)
                : state.active;
            setActive(count ? (from + move + count) % count : NO_ROW);
            return;
        }
        if (move)
        {
            open();
            return;
        }
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            const picked = state.rows[state.active]?.choice.value ?? input.value;
            commit(picked);
            return;
        }
        if (event.key === KeyName.Escape && state.list)
        {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });
    syncCue();
    return {
        node: root,
        input,
        Value: () => input.value.trim(),
        SetValue: (text) =>
        {
            input.value = text;
            syncCue();
        },
        Refresh: syncCue,
    };
}
