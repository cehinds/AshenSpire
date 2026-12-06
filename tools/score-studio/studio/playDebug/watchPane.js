// The Watch pane: live state for both sides of the fight, redrawn after every command. Values that
// changed light up; any row can be pinned to the top, and so can a typed field or sum.
import config from './playWatch.json' with { type: 'json' };
import { El } from '../workspace/kit/el.js';
import {
    AppendControls,
    Classes,
    OnEnter,
    PaneButton,
    PaneInput,
    PaneNote,
    PaneRoot,
    PaneRow,
} from './paneKit.js';
import { PaneWords } from './playWatchWords.js';
import {
    CanReadExpression,
    IsPinned,
    IsWatchChanged,
    LocateCount,
    LocatedWatchPath,
    PinExpression,
    PinnedValues,
    SubscribeWatch,
    UnpinExpression,
    WatchSnapshotNow,
} from './watchState.js';
import { WatchGroups } from './watchTree.js';

const { classes, tags, glyphs } = config;
const AREA = 'watch';
const NO_TEXT = '';
const NO_ITEMS = 0;

function words(key, tokens)
{
    return PaneWords(AREA, key, tokens);
}

function changedClass(isChanged)
{
    return isChanged && classes.changed;
}

function pinButton(path)
{
    const pinned = IsPinned(path);
    const button = PaneButton(
        pinned
            ? glyphs.remove
            : glyphs.pin,
        words(pinned
            ? 'unpinTip'
            : 'pinRowTip', { path }),
        () =>
        {
            if (pinned)
            {
                UnpinExpression(path);
                return;
            }
            PinExpression(path);
        },
    );
    return button;
}

function valueRow(item)
{
    const changePath = item.valuePath ?? item.path;
    const row = PaneRow(
        item.label,
        item.text,
        Classes(
            changedClass(IsWatchChanged(changePath)),
            item.muted && classes.muted,
            item.path === LocatedWatchPath() && classes.located,
        ),
    );
    row.title = item.path;
    row.setAttribute(config.rowPathAttribute, item.path);
    row.append(pinButton(item.path));
    return row;
}

function pinnedRow(pin)
{
    const text = pin.ok
        ? pin.text
        : words('unknownValue');
    const row = PaneRow(
        pin.expression,
        text,
        Classes(changedClass(pin.changed), !pin.ok && classes.muted),
    );
    row.append(PaneButton(
        glyphs.remove,
        words('unpinTip', { path: pin.expression }),
        () => UnpinExpression(pin.expression),
    ));
    return row;
}

function pinnedSection()
{
    const pins = PinnedValues();
    const head = El(tags.div, classes.group, words('pinned'));
    if (pins.length === NO_ITEMS)
    {
        return [head, PaneNote(words('noPins'), classes.muted)];
    }
    return [head, ...pins.map(pinnedRow)];
}

function groupSection(group)
{
    return [
        El(tags.div, classes.group, group.title),
        ...group.rows.map(valueRow),
    ];
}

function retryScroll(body, seen)
{
    seen.tries += 1;
    if (seen.tries <= config.locateTries)
    {
        requestAnimationFrame(() => scrollToLocated(body, seen));
    }
}

// A pane the dock has drawn but not yet attached scrolls on the next frame, once it is on the page.
function scrollToLocated(body, seen)
{
    if (seen.count === LocateCount())
    {
        return;
    }
    if (!body.isConnected)
    {
        retryScroll(body, seen);
        return;
    }
    seen.tries = NO_ITEMS;
    seen.count = LocateCount();
    body.querySelector(`.${classes.located}`)?.scrollIntoView(config.locateScroll);
}

function drawBody(body, seen)
{
    const snapshot = WatchSnapshotNow();
    if (!snapshot)
    {
        body.replaceChildren(PaneNote(words('waiting'), classes.empty));
        return;
    }
    const ended = snapshot.result
        ? [PaneNote(words('ended', { result: JSON.stringify(snapshot.result) }), classes.bad)]
        : [];
    body.replaceChildren(
        ...ended,
        ...pinnedSection(),
        ...WatchGroups(snapshot).flatMap(groupSection),
    );
    scrollToLocated(body, seen);
}

function pinForm(problem)
{
    const form = El(tags.div, classes.head);
    const input = PaneInput(words('expressionPlaceholder'));
    const add = () =>
    {
        const text = input.value.trim();
        if (!text)
        {
            return;
        }
        const readable = CanReadExpression(text);
        problem.textContent = readable
            ? NO_TEXT
            : words('badExpression');
        if (readable && PinExpression(text))
        {
            input.value = NO_TEXT;
        }
    };
    OnEnter(input, add);
    AppendControls(form, input, PaneButton(words('pin'), words('pinTip'), add));
    return form;
}

/** The Watch pane's content. */
export function CreateWatchPane()
{
    const body = El(tags.div, classes.list);
    const problem = PaneNote(NO_TEXT, classes.bad);
    const seen = {
        count: NO_ITEMS,
        tries: NO_ITEMS,
    };
    const forget = SubscribeWatch(() => drawBody(body, seen));
    const root = PaneRoot(forget);
    root.append(pinForm(problem), problem, body);
    drawBody(body, seen);
    return root;
}

