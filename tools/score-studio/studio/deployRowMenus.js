// The entries of the two menus on a Deploy & Lists row: the mode picker and the ⋮ actions.
import paneConfig from './deployPane.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    RenderMenuItem,
    RenderMenuSeparator,
} from './kit/vsMenuParts.js';
import { CloseDeployPopover } from './deployPopover.js';
import { Render } from '../dialogKit.js';

const {
    attributes: Attribute,
    classes: Classes,
    events: Events,
    tags: Tags,
    types: Types,
} = paneConfig;
const RowWords = Words.pane.row;
const ActionWords = Words.pane.actions;

function pickAndClose(run)
{
    return () =>
    {
        CloseDeployPopover();
        run();
    };
}

function matchesQuery(mode, query)
{
    return !query
        || mode.label.toLowerCase().includes(query)
        || mode.tip.toLowerCase().includes(query);
}

function renderModeSearch(onQuery)
{
    const input = Render({
        tag: Tags.input,
        type: Types.text,
        className: Classes.modeSearch,
        placeholder: DeployText(RowWords.modeSearch),
    });
    input.setAttribute(Attribute.ariaLabel, DeployText(RowWords.modeSearch));
    input.addEventListener(Events.input, () => onQuery(input.value.trim().toLowerCase()));
    return input;
}

/** The deploy modes, searchable, the current one ticked; the hover tip says what each does. */
export function BuildModeMenu(context, onPick)
{
    const items = context.modes.map(mode => ({
        mode,
        node: RenderMenuItem({
            label: mode.label,
            hint: mode.value === context.deployMode
                ? DeployText(RowWords.selectedMark)
                : '',
            title: mode.tip,
            selected: mode.value === context.deployMode,
            onPick: pickAndClose(() => onPick(mode.value)),
        }),
    }));
    const filter = (query) => items.forEach(({ mode, node }) =>
    {
        node.hidden = !matchesQuery(mode, query);
    });
    return [
        renderModeSearch(filter),
        ...items.map(({ node }) => node),
    ];
}

function actionItem(words, run)
{
    return RenderMenuItem({
        label: DeployText(words),
        onPick: pickAndClose(run),
    });
}

function moveItems(list, context, handlers)
{
    return [
        RenderMenuSeparator(),
        RenderMenuItem({
            label: DeployText(RowWords.moveUp),
            disabled: !context.canMoveUp,
            onPick: pickAndClose(() => handlers.onMove(list, paneConfig.moveUp)),
        }),
        RenderMenuItem({
            label: DeployText(RowWords.moveDown),
            disabled: !context.canMoveDown,
            onPick: pickAndClose(() => handlers.onMove(list, paneConfig.moveDown)),
        }),
    ];
}

/** Show or hide the items, Rename, Save, Save as, Export; and the deploy order while deployed. */
export function BuildRowMenu(list, context, handlers)
{
    return [
        actionItem(
            context.isOpen
                ? RowWords.hideItems
                : RowWords.showItems,
            () => handlers.onToggleOpen(list),
        ),
        actionItem(ActionWords.rename, () => handlers.onRename(list)),
        actionItem(ActionWords.save, () => handlers.onSave(list)),
        actionItem(ActionWords.saveAs, () => handlers.onSaveAs(list)),
        actionItem(ActionWords.exportJson, () => handlers.onExport(list)),
        ...(context.isDeployed
            ? moveItems(list, context, handlers)
            : []),
    ];
}
