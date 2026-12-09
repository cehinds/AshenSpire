// The Watch pane: live state for both sides of the fight, redrawn after every command. Values that
// changed light up; any row can be pinned to the top, and so can a typed field or sum.
import config from './playWatch.json' with { type: 'json' };
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import {
    IsDefValue,
    IsLiveValue,
    SetDefValue,
    SetLiveValue,
    SubscribeLiveChanges,
} from './liveEditState.js';
import bossConfig from './playBoss.json' with { type: 'json' };
import { PhaseStartOf, SubscribePhaseStarts } from './bossPhases.js';
import { JumpToPhaseStart, JumpToPhaseWhyNot } from './playRewind.js';
import { StudioText } from '../../studioText.js';
import { OpenActMenuAt } from './playDebugInspectMenu.js';
import {
    DomEvent,
    KeyName,
    DomTag,
    InputType,
    DomAttr,
} from '../kit/dom.js';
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
    WatchValueAt,
} from './watchState.js';
import { WatchGroups } from './watchTree.js';

const { classes, glyphs } = config;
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
        words(
            pinned
                ? 'unpinTip'
                : 'pinRowTip',
            { path },
        ),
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

const EDIT_TEXT = 'workspaceHosted.live.edit';
const PATH_SEPARATOR = '.';

// A fighter value the game lets Studio set (its HP, block, resources) can be edited in place.
function isEditable(item)
{
    if (item.def)
    {
        return true;
    }
    const field = item.path.split(PATH_SEPARATOR).at(-1);
    return protocol.patch.live.fields.includes(field)
        && typeof WatchValueAt(item.path) === 'number';
}

function commitDefEdit(item, input)
{
    const typed = item.def.kind === 'list'
        ? input.value.split(bossConfig.listSeparator).map((part) => part.trim()).filter(Boolean)
        : Number(input.value);
    SetDefValue(item.def.registry, item.def.id, item.def.path, typed, item.def.value);
}

function commitEdit(item, input)
{
    if (item.def)
    {
        commitDefEdit(item, input);
        return;
    }
    const number = Number(input.value);
    if (input.value !== '' && Number.isFinite(number))
    {
        SetLiveValue(item.path, number, WatchValueAt(item.path));
    }
}

function startEdit(item, valueCell)
{
    const input = El(DomTag.Input, config.editInput.class);
    input.type = item.def?.kind === 'list'
        ? InputType.text
        : config.editInput.type;
    input.value = item.def
        ? [].concat(item.def.value).join(bossConfig.listSeparator)
        : String(WatchValueAt(item.path));
    input.setAttribute(DomAttr.ariaLabel, StudioText(`${EDIT_TEXT}.label`, { path: item.path }));
    const stop = () => input.replaceWith(valueCell);
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            commitEdit(item, input);
            stop();
        }
        if (event.key === KeyName.Escape)
        {
            stop();
        }
    });
    input.addEventListener(DomEvent.Blur, stop);
    valueCell.replaceWith(input);
    input.focus();
}

function makeEditable(row, item)
{
    const valueCell = row.querySelector(`.${classes.value}`);
    valueCell.title = item.def
        ? StudioText('workspaceWatch.watch.bossPhase.editTip')
        : StudioText(`${EDIT_TEXT}.tip`);
    valueCell.classList.add(classes.editable);
    valueCell.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        startEdit(item, valueCell);
    });
}

// A boss phase row: when it began, and a button that rebuilds the fight just after it began.
function paintScrub(row, item)
{
    const { enemy, index, fired } = item.scrub;
    const start = PhaseStartOf(enemy, index);
    const valueCell = row.querySelector(`.${classes.value}`);
    valueCell.textContent = fired && start !== null
        ? StudioText('workspaceWatch.watch.bossPhase.fired', { at: start })
        : item.text;
    const why = fired
        ? JumpToPhaseWhyNot(enemy, index)
        : 'phaseNotFired';
    const jump = PaneButton(
        StudioText('workspaceWatch.watch.bossPhase.jump'),
        why === null
            ? StudioText('workspaceWatch.watch.bossPhase.jumpTip')
            : StudioText(`workspaceHosted.rewind.button.off.${why}`),
        () => JumpToPhaseStart(enemy, index),
    );
    jump.disabled = why !== null;
    row.append(jump);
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
            (IsLiveValue(item.path)
                || (item.def && IsDefValue(item.def.registry, item.def.id, item.def.path)))
                && classes.live,
        ),
    );
    row.title = item.path;
    row.setAttribute(config.rowPathAttribute, item.path);
    if (item.scrub)
    {
        paintScrub(row, item);
        return row;
    }
    row.append(pinButton(item.path));
    if (isEditable(item))
    {
        makeEditable(row, item);
    }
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
    const head = El(DomTag.Div, classes.group, words('pinned'));
    if (pins.length === NO_ITEMS)
    {
        return [head, PaneNote(words('noPins'), classes.muted)];
    }
    return [head, ...pins.map(pinnedRow)];
}

// A fighter's group opens the same menu a right-click on it in the game does.
function bindFighterMenu(node, group)
{
    if (!group.role)
    {
        return node;
    }
    node.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        event.preventDefault();
        OpenActMenuAt(
            {
                x: event.clientX,
                y: event.clientY,
            },
            {
                kind: group.role,
                id: group.name,
                instance: group.id,
                name: group.name,
            },
        );
    });
    return node;
}

function groupSection(group)
{
    return [
        El(DomTag.Div, classes.group, group.title),
        ...group.rows.map(valueRow),
    ].map((node) => bindFighterMenu(node, group));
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
    const form = El(DomTag.Div, classes.head);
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
    const body = El(DomTag.Div, classes.list);
    const problem = PaneNote(NO_TEXT, classes.bad);
    const seen = {
        count: NO_ITEMS,
        tries: NO_ITEMS,
    };
    const redraw = () => drawBody(body, seen);
    const stopWatch = SubscribeWatch(redraw);
    const stopLive = SubscribeLiveChanges(redraw);
    const stopPhases = SubscribePhaseStarts(redraw);
    const forget = () =>
    {
        stopWatch();
        stopLive();
        stopPhases();
    };
    const root = PaneRoot(forget);
    root.append(pinForm(problem), problem, body);
    drawBody(body, seen);
    return root;
}
