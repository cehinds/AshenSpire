// One list row of the Deploy & Lists pane: name, class and count, the optional mode selector and
// deploy toggle, a right-side unfold button, and the drawer with removable chips, the target
// JSON path and the inline actions. Pure rendering; every action goes to `handlers`.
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
import { MarkTile } from './kit/tileActions.js';

const {
    attributes: Attribute,
    classes: Classes,
    events: Events,
    keys: Keys,
    tags: Tags,
    types: Types,
    values: Values,
} = paneConfig;
const RowWords = Words.pane.row;
const ActionWords = Words.pane.actions;
const DeckKind = manifestConfig.kinds.deck.id;
const FOCUS_DELAY_MS = paneConfig.inputDelayMs;

function renderChip(list, entry, handlers)
{
    const name = EntryName(list.kind, entry);
    const remove = Render({
        tag: Tags.chipRemove,
        type: Types.button,
        className: Classes.chipRemove,
        textContent: DeployText(RowWords.chipRemove),
        title: DeployText(RowWords.removeChip, { name }),
    });
    remove.addEventListener(Events.click, () => handlers.onRemoveEntry(list, entry));
    return Render(
        {
            tag: Tags.chip,
            className: Classes.chip,
        },
        [
            Render({
                tag: Tags.chipLabel,
                textContent: name,
            }),
            remove,
        ],
    );
}

function renderActionButton(label, onPick)
{
    const button = Render({
        tag: Tags.action,
        type: Types.button,
        className: Classes.action,
        textContent: label,
    });
    button.addEventListener(Events.click, onPick);
    return button;
}

function renderDrawerActions(list, handlers)
{
    return Render(
        {
            tag: Tags.actions,
            className: Classes.actions,
        },
        [
            renderActionButton(DeployText(ActionWords.rename), () => handlers.onRename(list)),
            renderActionButton(DeployText(ActionWords.save), () => handlers.onSave(list)),
            renderActionButton(DeployText(ActionWords.saveAs), () => handlers.onSaveAs(list)),
            renderActionButton(DeployText(ActionWords.exportJson), () => handlers.onExport(list)),
        ],
    );
}

function renderDrawer(list, context, handlers)
{
    const chips = Render(
        {
            tag: Tags.chips,
            className: Classes.chips,
        },
        list.entries.map(entry => renderChip(list, entry, handlers)),
    );
    const path = Render({
        tag: Tags.path,
        className: Classes.path,
        textContent: DeployText(RowWords.targetPath, { path: context.targetPath }),
    });
    const drawer = Render(
        {
            tag: Tags.drawer,
            className: Classes.drawer,
        },
        [
            chips,
            path,
            renderDrawerActions(list, handlers),
        ],
    );
    drawer.hidden = !context.isOpen;
    return drawer;
}

function renderRenameInput(list, handlers)
{
    const input = Render({
        tag: Tags.nameInput,
        type: Types.text,
        className: Classes.nameInput,
        value: list.name,
    });
    const commit = () => handlers.onCommitRename(list, input.value.trim());
    input.addEventListener(Events.keyDown, (event) =>
    {
        if (event.key === Keys.enter)
        {
            commit();
        }
        if (event.key === Keys.escape)
        {
            handlers.onCancelRename();
        }
    });
    input.addEventListener(Events.blur, commit);
    setTimeout(
        () =>
        {
            input.focus();
            input.select();
        },
        FOCUS_DELAY_MS,
    );
    return input;
}

function renderName(list, context, handlers)
{
    if (context.isRenaming)
    {
        return renderRenameInput(list, handlers);
    }
    const name = Render({
        tag: Tags.name,
        className: Classes.name,
        textContent: list.name,
        title: DeployText(RowWords.renameTip),
    });
    name.addEventListener(Events.dblClick, () => handlers.onRename(list));
    return name;
}

function renderSub(list)
{
    const classPill = Render({
        tag: Tags.pill,
        className: list.assignedClassId
            ? Classes.pill
            : [Classes.pill, Classes.pillClassless].join(Values.classSeparator),
        textContent: list.assignedClassId
            ? DeployText(RowWords.classLabel, { name: ClassName(list.assignedClassId) })
            : DeployText(RowWords.classless),
    });
    const countWords = list.kind === DeckKind
        ? RowWords.cards
        : RowWords.gear;
    return Render(
        {
            tag: Tags.sub,
            className: Classes.sub,
        },
        [
            classPill,
            Render({
                tag: Tags.name,
                textContent: DeployPluralText(countWords, list.entries.length),
            }),
        ],
    );
}

function renderModeSelect(list, context, handlers)
{
    const select = Render(
        {
            tag: Tags.select,
            className: Classes.mode,
            title: DeployText(Words.pane.modesTip),
        },
        context.modes.map(mode => Render({
            tag: Tags.option,
            value: mode.value,
            textContent: mode.label,
        })),
    );
    select.value = context.deployMode;
    select.addEventListener(Events.change, () => handlers.onMode(list, select.value));
    return select;
}

function renderDeployToggle(list, context, handlers)
{
    const input = Render({
        tag: Tags.check,
        type: Types.checkbox,
        checked: context.isDeployed,
    });
    input.addEventListener(Events.change, () => handlers.onToggleDeploy(list));
    return Render(
        {
            tag: Tags.label,
            className: Classes.toggle,
            title: DeployText(RowWords.deployToggle),
        },
        [
            input,
            Render({
                tag: Tags.name,
                textContent: DeployText(RowWords.deployToggle),
            }),
        ],
    );
}

function renderUnfold(list, context, handlers)
{
    const button = Render({
        tag: Tags.unfold,
        type: Types.button,
        className: Classes.unfold,
        textContent: context.isOpen
            ? DeployText(RowWords.fold)
            : DeployText(RowWords.unfold),
        title: context.isOpen
            ? DeployText(RowWords.foldTip)
            : DeployText(RowWords.unfoldTip),
    });
    button.setAttribute(Attribute.ariaExpanded, String(context.isOpen));
    button.addEventListener(Events.click, () => handlers.onToggleOpen(list));
    return button;
}

function renderRemoveFromDeploy(list, handlers)
{
    const button = Render({
        tag: Tags.remove,
        type: Types.button,
        className: Classes.remove,
        textContent: DeployText(RowWords.removeGlyph),
        title: DeployText(RowWords.remove),
    });
    button.setAttribute(Attribute.ariaLabel, DeployText(RowWords.remove));
    button.addEventListener(Events.click, () => handlers.onToggleDeploy(list));
    return button;
}

function renderRowControls(list, context, handlers)
{
    const controls = [];
    if (context.showMode)
    {
        controls.push(
            renderModeSelect(list, context, handlers),
            renderRemoveFromDeploy(list, handlers),
        );
    }
    else
    {
        controls.push(renderDeployToggle(list, context, handlers));
    }
    controls.push(renderUnfold(list, context, handlers));
    return controls;
}

function renderRow(list, context, handlers)
{
    const main = Render(
        {
            tag: Tags.main,
            className: Classes.main,
        },
        [
            renderName(list, context, handlers),
            renderSub(list),
        ],
    );
    return Render(
        {
            tag: Tags.row,
            className: Classes.row,
        },
        [
            main,
            ...renderRowControls(list, context, handlers),
        ],
    );
}

function wireReorder(card, list, handlers)
{
    card.draggable = true;
    card.addEventListener(Events.dragStart, (event) =>
    {
        event.dataTransfer.setData(Values.dragData, list.id);
        event.dataTransfer.effectAllowed = Values.moveEffect;
    });
    card.addEventListener(Events.dragOver, (event) =>
    {
        event.preventDefault();
        card.classList.add(Classes.cardDropTarget);
    });
    card.addEventListener(Events.dragEnd, () => card.classList.remove(Classes.cardDropTarget));
    card.addEventListener(Events.drop, (event) =>
    {
        event.preventDefault();
        card.classList.remove(Classes.cardDropTarget);
        handlers.onReorder(event.dataTransfer.getData(Values.dragData), list.id);
    });
}

/** The card for one list. `context` says how it is shown; `handlers` receives every action. */
export function RenderListCard(list, context, handlers)
{
    const card = Render(
        {
            tag: Tags.block,
            className: context.isOpen
                ? [Classes.card, Classes.cardOpen].join(Values.classSeparator)
                : Classes.card,
        },
        [
            renderRow(list, context, handlers),
            renderDrawer(list, context, handlers),
        ],
    );
    if (context.reorderable)
    {
        wireReorder(card, list, handlers);
    }
    if (context.acceptsDrops)
    {
        MarkTile(
            card,
            {
                kind: list.kind,
                id: list.id,
                name: list.name,
                mergeOnly: true,
            },
        );
    }
    return card;
}
