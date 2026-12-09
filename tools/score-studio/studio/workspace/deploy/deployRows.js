// The Deploy & Lists rows, from the mockup's renderRow and renderList: deploy checkbox, kind badge,
// name, class and count, the mode dropdown (while deployed) and a ⋮ menu; an open row shows its
// items as chips. Every action goes through the action table.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { MakeComponent, MenuButton } from '../kit/components.js';
import { El, Highlight } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { MakeReorderable } from '../kit/reorder.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { DeployActions } from './deployActions.js';
import { DeployMoveOfDrag } from './deployRowsModel.js';
import { IsRowOpen, ToggleRowOpen } from './deployState.js';

const { classes, textKeys, attributes, glyphs, step } = deployConfig;
const DROPDOWN_COMPONENT = 'dropdown';

function text(key, tokens)
{
    return StudioText(textKeys[key], tokens);
}

function kindWord(kind)
{
    return text(kind === deployConfig.kinds.deck
        ? 'kindDeck'
        : 'kindLoadout');
}

function buildCheckbox(row)
{
    const box = El(DomTag.Input);
    box.type = InputType.checkbox;
    box.checked = row.isDeployed;
    box.title = text('deployToggle');
    box.addEventListener(DomEvent.Change, () => DeployActions.toggle(row));
    return box;
}

function buildModeButton(row, context)
{
    const current = context.modes.find(mode => mode.value === row.deployMode) ?? context.modes[0];
    const button = MakeComponent(DROPDOWN_COMPONENT);
    button.textContent = `${current.label}${text('modeCaret')}`;
    button.title = text('modeTip', { tip: current.tip });
    button.dataset[kit.menu.anchorDataKey] = kit.menu.anchorDataValue;
    button.classList.add(classes.mode);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        ValuePicker(
            button,
            context.modes,
            current.value,
            mode => DeployActions.setMode(row, mode),
            { placeholder: text('modeSearch') },
        );
    });
    return button;
}

function menuEntry(icon, labelKey, run)
{
    return {
        icon,
        label: text(labelKey),
        run,
    };
}

function rowMenuEntries(row)
{
    const entries = [
        menuEntry(
            glyphs.items,
            IsRowOpen(row.id)
                ? 'hideItems'
                : 'showItems',
            () => ToggleRowOpen(row.id),
        ),
        menuEntry(glyphs.rename, 'rename', () => DeployActions.rename(row)),
        menuEntry(glyphs.save, 'save', () => DeployActions.save(row)),
        menuEntry(glyphs.saveAs, 'saveAs', () => DeployActions.saveAs(row)),
        menuEntry(glyphs.export, 'exportJson', () => DeployActions.exportJson(row)),
    ];
    if (row.canMoveUp)
    {
        entries.push(menuEntry(glyphs.moveUp, 'moveUp', () => DeployActions.move(row, step.up)));
    }
    if (row.canMoveDown)
    {
        entries.push(
            menuEntry(glyphs.moveDown, 'moveDown', () => DeployActions.move(row, step.down)),
        );
    }
    return entries;
}

function buildMoreButton(row)
{
    const button = MenuButton();
    button.setAttribute(DomAttr.ariaLabel, text('moreLabel', { name: row.name }));
    BindMenu(button, () => rowMenuEntries(row));
    return button;
}

function buildChip(row, entry)
{
    const chip = El(DomTag.Span, classes.chip);
    const remove = El(DomTag.Button, classes.chipRemove, text('chipRemove'));
    remove.title = text('removeChip', { name: entry.name });
    remove.addEventListener(DomEvent.Click, () => DeployActions.removeEntry(row, entry.id));
    chip.append(entry.name, remove);
    return chip;
}

function buildRowBody(row, context)
{
    const body = El(DomTag.Div, classes.rowBody);
    const chips = El(DomTag.Div, classes.chips);
    if (row.entries.length === 0)
    {
        const emptyKey = row.kind === deployConfig.kinds.deck
            ? 'emptyDeck'
            : 'emptyLoadout';
        chips.append(El(DomTag.Span, classes.meta, text(emptyKey)));
    }
    row.entries.forEach(entry => chips.append(buildChip(row, entry)));
    body.append(chips, El(DomTag.Span, classes.file, context.targetPath(row.kind)));
    return body;
}

function buildLine(row, context)
{
    const line = El(DomTag.Div, classes.line);
    const badge = El(
        DomTag.Span,
        `${classes.badge} ${row.kind}`,
        deployConfig.kindGlyphs[row.kind],
    );
    badge.title = kindWord(row.kind);
    badge.setAttribute(DomAttr.ariaLabel, kindWord(row.kind));
    const name = El(DomTag.Span, classes.name);
    name.append(Highlight(row.name, context.query));
    name.title = row.nameTip;
    line.append(
        buildCheckbox(row),
        badge,
        name,
        El(DomTag.Span, classes.meta, row.meta),
        El(DomTag.Span, classes.push),
    );
    if (row.isDeployed)
    {
        line.append(buildModeButton(row, context));
    }
    line.append(buildMoreButton(row));
    line.style.cursor = deployConfig.pointerCursor;
    line.title = text('rowTip');
    line.addEventListener(DomEvent.Click, (event) =>
    {
        if (!event.target.closest(deployConfig.interactiveSelector))
        {
            ToggleRowOpen(row.id);
        }
    });
    return line;
}

/** One list's row; `context` has modes, query and targetPath(kind). */
export function RenderDeployRow(row, context)
{
    const isOpen = IsRowOpen(row.id);
    const node = El(DomTag.Div, isOpen
        ? `${classes.row} ${classes.rowOpen}`
        : classes.row);
    node.dataset[attributes.keyData] = row.id;
    node.append(buildLine(row, context));
    if (isOpen)
    {
        node.append(buildRowBody(row, context));
    }
    return node;
}

/** Draws the rows into the list element, or the empty words when there are none. */
export function RenderDeployList(listElement, rows, context)
{
    listElement.replaceChildren();
    if (rows.length === 0)
    {
        listElement.append(El(DomTag.Span, classes.empty, context.emptyText));
        return;
    }
    rows.forEach(row => listElement.append(RenderDeployRow(row, context)));
}

/** Lets a deployed row be dragged to a new place in the deploy order. */
export function MakeDeployListReorderable(listElement, deployIdsOf)
{
    MakeReorderable(listElement, {
        itemSelector: deployConfig.rowSelector,
        axis: deployConfig.reorderAxis,
        onMove: (from, to, keys) =>
        {
            const move = DeployMoveOfDrag(deployIdsOf(), keys, from, to);
            if (move)
            {
                DeployActions.moveToIndex(move.fromIndex, move.toIndex);
            }
        },
    });
}
