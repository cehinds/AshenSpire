// One list row of the Deploy & Lists pane, from the workspace mockup: deploy checkbox, kind
// badge, name, class and count, the mode picker (only while deployed) and a ⋮ menu, with the
// open row's chips and file below. Pure rendering; every action goes to `handlers`.
import paneConfig from './deployPane.json' with { type: 'json' };
import manifestConfig from './deployManifest.json' with { type: 'json' };
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import {
    ClassName,
    EntryName,
} from './deployListsSource.js';
import { Render } from '../dialogKit.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './kit/dom.js';
import { MarkTile } from './kit/tileActions.js';
import { OpenDeployPopover } from './deployPopover.js';
import {
    BuildModeMenu,
    BuildRowMenu,
} from './deployRowMenus.js';

const {
    classes: Classes,
    values: Values,
} = paneConfig;
const RowWords = Words.pane.row;
const DeckKind = manifestConfig.kinds.deck.id;
const LoadoutKind = manifestConfig.kinds.loadout.id;
const KindWords = {
    [DeckKind]: RowWords.kindDeck,
    [LoadoutKind]: RowWords.kindLoadout,
};
const NO_MATCH = -1;

/** The text with the first match of `query` marked, as a span. */
function renderHighlighted(text, query)
{
    const span = Render({ tag: DomTag.Span });
    const needle = query.trim().toLowerCase();
    const at = needle
        ? text.toLowerCase().indexOf(needle)
        : NO_MATCH;
    if (at === NO_MATCH)
    {
        span.textContent = text;
        return span;
    }
    span.append(
        text.slice(0, at),
        Render({
            tag: DomTag.Mark,
            textContent: text.slice(at, at + needle.length),
        }),
        text.slice(at + needle.length),
    );
    return span;
}

function renderChip(list, entry, handlers)
{
    const name = EntryName(list.kind, entry);
    const remove = Render({
        tag: DomTag.Button,
        type: InputType.button,
        className: Classes.chipRemove,
        textContent: DeployText(RowWords.chipRemove),
        title: DeployText(RowWords.removeChip, { name }),
    });
    remove.addEventListener(DomEvent.Click, () => handlers.onRemoveEntry(list, entry));
    return Render(
        {
            tag: DomTag.Span,
            className: Classes.chip,
        },
        [
            name,
            remove,
        ],
    );
}

function renderBody(list, context, handlers)
{
    const emptyWords = list.kind === DeckKind
        ? RowWords.emptyDeck
        : RowWords.emptyLoadout;
    const chips = Render(
        {
            tag: DomTag.Div,
            className: Classes.chips,
        },
        list.entries.length
            ? list.entries.map(entry => renderChip(list, entry, handlers))
            : [
                Render({
                    tag: DomTag.Span,
                    className: Classes.meta,
                    textContent: DeployText(emptyWords),
                }),
            ],
    );
    return Render(
        {
            tag: DomTag.Div,
            className: Classes.body,
        },
        [
            chips,
            Render({
                tag: DomTag.Span,
                className: Classes.file,
                textContent: context.targetPath,
            }),
        ],
    );
}

function renderRenameInput(list, handlers)
{
    const input = Render({
        tag: DomTag.Input,
        type: InputType.text,
        className: Classes.renameInput,
        value: list.name,
    });
    const commit = () => handlers.onCommitRename(list, input.value.trim());
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            commit();
        }
        if (event.key === KeyName.Escape)
        {
            handlers.onCancelRename();
        }
    });
    input.addEventListener(DomEvent.Blur, commit);
    setTimeout(
        () =>
        {
            input.focus();
            input.select();
        },
        paneConfig.inputDelayMs,
    );
    return input;
}

function renderName(list, context, handlers)
{
    if (context.isRenaming)
    {
        return renderRenameInput(list, handlers);
    }
    const name = Render(
        {
            tag: DomTag.Span,
            className: Classes.name,
            title: DeployText(RowWords.renameTip),
        },
        [renderHighlighted(list.name, context.search)],
    );
    name.addEventListener(DomEvent.DoubleClick, () => handlers.onRename(list));
    return name;
}

function renderMeta(list)
{
    const countWords = list.kind === DeckKind
        ? RowWords.cards
        : RowWords.gear;
    const className = list.assignedClassId
        ? ClassName(list.assignedClassId)
        : DeployText(RowWords.classless);
    return Render({
        tag: DomTag.Span,
        className: Classes.meta,
        textContent: [
            className,
            DeployPluralText(countWords, list.entries.length),
        ].join(DeployText(RowWords.metaSeparator)),
    });
}

function renderCheckbox(list, context, handlers)
{
    const input = Render({
        tag: DomTag.Input,
        type: InputType.checkbox,
        checked: context.isDeployed,
        title: DeployText(RowWords.deployTip),
    });
    input.setAttribute(DomAttr.ariaLabel, DeployText(RowWords.deployTip));
    input.addEventListener(DomEvent.Change, () => handlers.onToggleDeploy(list));
    return input;
}

function renderMenuButton(className, text, label)
{
    const button = Render({
        tag: DomTag.Button,
        type: InputType.button,
        className,
        textContent: text,
    });
    button.setAttribute(DomAttr.ariaLabel, label);
    button.setAttribute(DomAttr.ariaHasPopup, Values.popupMenu);
    return button;
}

function renderModeButton(list, context, handlers)
{
    const current = context.modes.find(mode => mode.value === context.deployMode)
        || context.modes[0];
    const button = renderMenuButton(
        Classes.mode,
        `${current.label}${DeployText(RowWords.modeCaret)}`,
        DeployText(RowWords.modeTip, { tip: current.tip }),
    );
    button.title = DeployText(RowWords.modeTip, { tip: current.tip });
    button.addEventListener(DomEvent.Click, () => OpenDeployPopover(
        button,
        () => BuildModeMenu(context, mode => handlers.onMode(list, mode)),
        { alignRight: true },
    ));
    return button;
}

function renderMoreButton(list, context, handlers)
{
    const button = renderMenuButton(
        Classes.icon,
        DeployText(RowWords.moreGlyph),
        DeployText(RowWords.moreLabel, { name: list.name }),
    );
    button.addEventListener(DomEvent.Click, () => OpenDeployPopover(
        button,
        () => BuildRowMenu(list, context, handlers),
        { alignRight: true },
    ));
    return button;
}

function renderLine(list, context, handlers)
{
    const line = Render(
        {
            tag: DomTag.Div,
            className: Classes.line,
            title: DeployText(RowWords.rowTip),
        },
        [
            renderCheckbox(list, context, handlers),
            Render({
                tag: DomTag.Span,
                className: [
                    Classes.badge,
                    list.kind,
                ].join(Values.classSeparator),
                textContent: DeployText(KindWords[list.kind]),
            }),
            renderName(list, context, handlers),
            renderMeta(list),
            Render({
                tag: DomTag.Span,
                className: Classes.push,
            }),
            ...(context.isDeployed
                ? [renderModeButton(list, context, handlers)]
                : []),
            renderMoreButton(list, context, handlers),
        ],
    );
    line.addEventListener(DomEvent.Click, (event) =>
    {
        if (!event.target.closest(paneConfig.interactiveSelector))
        {
            handlers.onToggleOpen(list);
        }
    });
    return line;
}

/** The row for one list. `context` says how it is shown; `handlers` receives every action. */
export function RenderListRow(list, context, handlers)
{
    const row = Render(
        {
            tag: DomTag.Div,
            className: context.isOpen
                ? [
                    Classes.row,
                    Classes.rowOpen,
                ].join(Values.classSeparator)
                : Classes.row,
        },
        [
            renderLine(list, context, handlers),
            ...(context.isOpen
                ? [renderBody(list, context, handlers)]
                : []),
        ],
    );
    MarkTile(
        row,
        {
            kind: list.kind,
            id: list.id,
            name: list.name,
            mergeOnly: true,
        },
    );
    return row;
}
