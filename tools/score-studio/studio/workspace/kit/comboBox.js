// One combobox for the whole kit: a text box over a searchable list that also keeps free text.
// The list is a tree of groups (by the parents in an id) or a flat list; text matches closest
// first. A typed value outside the list shows a "new" cue, a rejected one a red border. The list
// is drawn inside the box's open dialog so it sits above a modal. Words and classes are in
// comboBox.json; the rules are in comboBoxModel.js.
import config from './comboBox.json' with { type: 'json' };
import { FillTemplate } from '../../../../../engine/runtime/textTemplate.js';
import { DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { El, Highlight } from './el.js';
import { ShowMenu } from './menu.js';
import {
    BuildTree,
    GroupCount,
    OrderChoices,
    RankChoices,
} from './comboBoxModel.js';
import { EnsureStyles } from './styleLink.js';

const { classes, words, glyphs, tree } = config;
const FIRST = 0;
const STEP = 1;
const NO_ROW = -1;
const SORT_WORDS = {
    alphabetical: words.sortAlphabetical,
    domain: words.sortDomain,
    mostUsed: words.sortMostUsed,
    recent: words.sortRecent,
};

function readStored(key, fallback)
{
    try
    {
        return JSON.parse(globalThis.localStorage?.getItem(key)) ?? fallback;
    }
    catch
    {
        return fallback;
    }
}

function pixels(value)
{
    return value + config.pixelUnit;
}

function optionNode(choice, query, depth)
{
    const row = El(DomTag.Div, classes.option);
    row.style.paddingLeft = pixels(depth * tree.indentPx);
    if (choice.thumbUrl)
    {
        const thumb = El(DomTag.Image, classes.thumb);
        thumb.src = choice.thumbUrl;
        thumb.alt = config.empty;
        row.append(thumb);
    }
    const label = El(DomTag.Span, classes.label);
    label.append(Highlight(String(choice.label ?? choice.value), query));
    row.append(label, El(DomTag.Span, classes.hint, choice.hint ?? config.empty));
    row.title = [choice.label, choice.value].filter(Boolean).join(config.joinDash);
    return row;
}

class ComboBoxControl
{
    constructor(options)
    {
        EnsureStyles(import.meta.url, config.stylesheet);
        this.options = options;
        this.list = null;
        this.rows = [];
        this.active = NO_ROW;
        this.folded = new Set();
        this.storeKey = tree.storageKeyPrefix + (options.id ?? config.empty) + tree.storageSeparator;
        this.sort = readStored(this.storeKey + tree.sortKey, tree.defaultSort);
        this.build();
    }

    build()
    {
        const { options } = this;
        this.root = El(DomTag.Div, classes.root);
        this.input = El(DomTag.Input, classes.input);
        this.input.type = config.inputType;
        this.input.placeholder = options.placeholder ?? config.empty;
        this.input.value = options.value ?? config.empty;
        this.input.setAttribute(config.roleAttribute, config.ariaRole);
        this.cue = El(DomTag.Span, classes.cue, words.newTag);
        this.cue.title = words.newTip;
        const lead = options.leading && El(DomTag.Span, classes.leading);
        lead?.append(options.leading);
        this.root.append(...[lead, this.input, this.cue, this.sortButton(), this.caretButton(),
            ...(options.extra ?? [])].filter(Boolean));
        this.wire();
        this.SyncCue();
    }

    toolButton(className, glyph, tip, onClick)
    {
        const button = El(DomTag.Button, className, glyph);
        button.type = config.buttonType;
        button.title = tip;
        button.tabIndex = config.noTabIndex;
        button.addEventListener(DomEvent.MouseDown, (event) => event.preventDefault());
        button.addEventListener(DomEvent.Click, onClick);
        return button;
    }

    sortButton()
    {
        if (!this.options.tree)
        {
            return null;
        }
        return this.toolButton(classes.sortButton, glyphs.sort, words.sortTip, () =>
        {
            this.close();
            ShowMenu(this.root, this.sortEntries());
        });
    }

    caretButton()
    {
        return this.toolButton(classes.caret, glyphs.caret, words.caretTip, () =>
        {
            this.input.focus();
            this.open(true);
        });
    }

    sortEntries()
    {
        return tree.sorts.map((sort) => ({
            icon: sort === this.sort
                ? config.checkGlyph
                : config.empty,
            label: SORT_WORDS[sort],
            run: () =>
            {
                this.sort = sort;
                localStorage.setItem(this.storeKey + tree.sortKey, JSON.stringify(sort));
                this.input.focus();
            },
        }));
    }

    all()
    {
        const { choices, exclude } = this.options;
        const given = choices instanceof Function
            ? choices()
            : choices;
        const hidden = new Set(exclude?.() ?? []);
        return given.filter((choice) => !hidden.has(choice.value));
    }

    IsKnown(text)
    {
        return this.all().some((choice) => choice.value === text);
    }

    SyncCue()
    {
        const text = this.input.value.trim();
        const problem = this.options.problemOf?.(text) ?? null;
        const isNew = (this.options.allowNew ?? true) && text !== config.empty
            && !this.IsKnown(text) && !problem;
        this.cue.hidden = !isNew;
        this.root.classList.toggle(classes.isNew, isNew);
        this.root.classList.toggle(classes.isInvalid, Boolean(problem));
        this.root.title = problem ?? config.empty;
        this.input.setAttribute(config.ariaInvalid, String(Boolean(problem)));
    }

    close()
    {
        this.list?.remove();
        this.list = null;
        this.input.setAttribute(config.ariaExpanded, config.falseText);
        this.root.classList.remove(classes.isOpen);
    }

    commit(text)
    {
        const { options } = this;
        const clean = text.trim();
        const rejected = options.problemOf?.(clean)
            || ((options.allowNew ?? true) === false && !this.IsKnown(clean));
        if (!clean || rejected)
        {
            return;
        }
        const isNew = !this.IsKnown(clean);
        this.input.value = options.clearOnCommit
            ? config.empty
            : clean;
        this.close();
        this.remember(clean);
        this.SyncCue();
        options.onCommit?.(clean, { isNew });
    }

    remember(value)
    {
        const recent = readStored(this.storeKey + tree.recentKey, []).filter((one) => one !== value);
        const next = [value, ...recent].slice(FIRST, tree.recentLimit);
        localStorage.setItem(this.storeKey + tree.recentKey, JSON.stringify(next));
    }

    usage()
    {
        if (this.sort === tree.recentSort)
        {
            const recent = readStored(this.storeKey + tree.recentKey, []);
            return Object.fromEntries(recent.map((value, at) => [value, recent.length - at]));
        }
        return this.options.usageOf?.() ?? {};
    }

    setActive(index)
    {
        this.rows.forEach((row, at) => row.node.classList.toggle(classes.active, at === index));
        this.active = index;
        this.rows[index]?.node.scrollIntoView?.(config.scrollOptions);
    }

    place()
    {
        const box = this.root.getBoundingClientRect();
        const { style } = this.list;
        style.position = config.positionStyle.position;
        style.zIndex = config.positionStyle.zIndex;
        style.left = pixels(box.left);
        style.width = pixels(box.width);
        style.top = pixels(box.bottom + config.listGap);
        style.maxHeight = pixels(config.listMaxHeight);
    }

    addOption(choice, query, depth)
    {
        const node = optionNode(choice, query, depth);
        node.addEventListener(DomEvent.MouseDown, (event) =>
        {
            event.preventDefault();
            this.commit(choice.value);
        });
        this.rows.push({
            node,
            choice,
        });
        this.list.append(node);
    }

    addGroup(group, query, depth)
    {
        const key = group.path.join(config.joinDash);
        const open = Boolean(query) || !this.folded.has(key);
        const head = El(DomTag.Div, classes.group);
        head.style.paddingLeft = pixels(depth * tree.indentPx);
        head.append(
            El(DomTag.Span, classes.groupCaret, open
                ? glyphs.open
                : glyphs.closed),
            El(DomTag.Span, classes.label, FillTemplate(words.groupLabel, {
                label: group.label,
                count: GroupCount(group),
            })),
        );
        head.title = words.foldTip;
        head.addEventListener(DomEvent.MouseDown, (event) =>
        {
            event.preventDefault();
            if (open)
            {
                this.folded.add(key);
            }
            else
            {
                this.folded.delete(key);
            }
            this.open(this.showAll);
        });
        this.list.append(head);
        if (open)
        {
            this.addNode(group, query, depth + STEP);
        }
    }

    addNode(node, query, depth)
    {
        node.items.forEach((choice) => this.addOption(choice, query, depth));
        node.children.forEach((child) => this.addGroup(child, query, depth));
    }

    addFlat(shown, query)
    {
        let group = null;
        for (const choice of shown)
        {
            const heading = this.sort === tree.domainSort
                ? choice.domain
                : choice.group;
            if (heading && heading !== group)
            {
                group = heading;
                this.list.append(El(DomTag.Div, classes.head, group));
            }
            this.addOption(choice, query, FIRST);
        }
    }

    fill(query)
    {
        const ranked = query
            ? RankChoices(this.all(), query)
            : this.all();
        const treeMode = this.options.tree && (query || this.sort === tree.defaultSort);
        if (treeMode)
        {
            const root = BuildTree(ranked, this.options.prefixes ?? [], Boolean(query));
            this.addNode(root, query, FIRST);
        }
        else
        {
            this.addFlat(OrderChoices(ranked, this.sort, this.usage()), query);
        }
        if (!this.rows.length)
        {
            this.list.append(El(DomTag.Div, classes.empty, words.noMatches));
        }
    }

    open(showAll = false)
    {
        this.showAll = showAll;
        const query = showAll
            ? config.empty
            : this.input.value.trim();
        this.list?.remove();
        this.list = El(DomTag.Div, classes.list);
        this.rows = [];
        this.fill(query);
        (this.root.closest(config.dialogSelector) ?? document.body).append(this.list);
        this.place();
        this.input.setAttribute(config.ariaExpanded, config.trueText);
        this.root.classList.add(classes.isOpen);
        this.setActive(NO_ROW);
    }

    onKey(event)
    {
        const move = {
            [KeyName.ArrowDown]: STEP,
            [KeyName.ArrowUp]: -STEP,
        }[event.key];
        if (move)
        {
            event.preventDefault();
            this.list
                ? this.step(move)
                : this.open();
            return;
        }
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            this.commit(this.rows[this.active]?.choice.value ?? this.input.value);
            return;
        }
        if (event.key === KeyName.Escape && this.list)
        {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }

    step(move)
    {
        const count = this.rows.length;
        const from = this.active === NO_ROW
            ? (move > FIRST ? NO_ROW : count)
            : this.active;
        this.setActive(count
            ? (from + move + count) % count
            : NO_ROW);
    }

    wire()
    {
        this.input.addEventListener(DomEvent.Input, () =>
        {
            this.SyncCue();
            this.options.onText?.(this.input.value);
            this.open();
        });
        this.input.addEventListener(DomEvent.Focus, () => this.open());
        this.input.addEventListener(DomEvent.Blur, () => this.close());
        this.input.addEventListener(DomEvent.MouseDown, () =>
        {
            if (!this.list)
            {
                queueMicrotask(() => this.open());
            }
        });
        this.input.addEventListener(DomEvent.KeyDown, (event) => this.onKey(event));
    }
}

/**
 * `choices` is a list or a function giving one ({ value, label, hint, group, domain, thumbUrl });
 * `tree: true` groups it by the parents in each value (with `prefixes` of known id prefixes) and
 * adds the sort button; `exclude()` lists values to leave out; `problemOf(text)` gives a reason
 * a text is rejected; `onCommit(text, { isNew })` runs on a pick or Enter, `onText(text)` on
 * every edit; `leading` is a node at the box's left; `id` remembers the sort and recent picks.
 */
export function ComboBox(options)
{
    const control = new ComboBoxControl(options);
    return {
        node: control.root,
        input: control.input,
        Value: () => control.input.value.trim(),
        SetValue: (text) =>
        {
            control.input.value = text;
            control.SyncCue();
        },
        Refresh: () => control.SyncCue(),
    };
}
