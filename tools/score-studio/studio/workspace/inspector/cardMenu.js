// The card's ⋮ menu: Studio's own card actions (CardMenuActions) in the mockup's menu shape,
// and the Class and Type fields when the header is too narrow to show them.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CardMenuActions } from '../../cardJsonDialog.js';
import { WorkspaceToast } from '../kit/toast.js';
import { BasicsRows } from './cardViewModel.js';
import { IsAutoName, SetAutoName, WithCardSelected } from './cardFieldEdits.js';
import { RunAfterConfirm } from './confirmAction.js';
import { PickAndApply, ToastWithUndo } from './inspectorUi.js';
import { DeckMenuRunner, ExtraPickMenus, PickMenuItem } from './cardDeckMenu.js';

const { menu, glyphs } = inspector;
const SEPARATOR_ENTRY = '-';
const TIGHT_TIP_TEXT = 'workspaceInspector.header.tightTip';

function isSkipped(action)
{
    return menu.skipKeys.some((key) => StudioText(key) === action.label);
}

function iconOf(action)
{
    const key = Object.keys(menu.icons).find((textKey) => StudioText(textKey) === action.label);
    return key
        ? menu.icons[key]
        : menu.defaultIcon;
}

function isDanger(action)
{
    return menu.dangerKeys.some((key) => StudioText(key) === action.label);
}

function confirmKeyOf(action)
{
    return Object.keys(menu.confirms).find((key) => StudioText(key) === action.label);
}

function runnerOf(card, action, anchor)
{
    if (action.enabled === false)
    {
        return () => WorkspaceToast(action.hint || action.label, null);
    }
    const deckMenu = DeckMenuRunner(card, action, anchor);
    if (deckMenu)
    {
        return deckMenu;
    }
    const run = () => WithCardSelected(card.id, () => action.run());
    const key = confirmKeyOf(action);
    return key
        ? RunAfterConfirm(menu.confirms[key], card.name, run)
        : run;
}

function itemOf(card, action, anchor)
{
    return {
        icon: iconOf(action),
        label: action.label,
        tip: action.hint,
        danger: isDanger(action),
        run: runnerOf(card, action, anchor),
    };
}

function entryOf(card, action, anchor)
{
    return action.separator
        ? SEPARATOR_ENTRY
        : itemOf(card, action, anchor);
}

// Puts each pick menu that is not a Studio action right after the action it names.
function withPickMenus(card, actions, entries, anchor)
{
    const result = [...entries];
    for (const pick of ExtraPickMenus())
    {
        const index = actions.findIndex((action) => action.label === pick.after);
        const position = index < 0
            ? result.length
            : index + 1;
        result.splice(position, 0, PickMenuItem(card, pick.name, anchor));
    }
    return result;
}

function studioItems(card, anchor)
{
    const actions = [];
    WithCardSelected(card.id, () => actions.push(...CardMenuActions()));
    const shown = actions.filter((action) => !isSkipped(action));
    const entries = shown.map((action) => entryOf(card, action, anchor));
    return withPickMenus(card, shown, entries, anchor);
}

function tightItem(card, fieldId, anchor)
{
    const [row] = BasicsRows(card, [fieldId]);
    return {
        icon: glyphs.fieldIcon,
        label: `${row.label}: ${row.text}`,
        tip: StudioText(TIGHT_TIP_TEXT),
        run: () => PickAndApply(anchor, card, row),
    };
}

function autoNameItem(card)
{
    const auto = IsAutoName(card);
    const state = auto
        ? menu.autoName.on
        : menu.autoName.off;
    return {
        icon: glyphs.autoName,
        label: StudioText(menu.autoName.label),
        hint: StudioText(state.hint),
        tip: StudioText(menu.autoName.tip),
        run: () =>
        {
            SetAutoName(card.id, !auto);
            ToastWithUndo(StudioText(state.toast));
        },
    };
}

/** The menu's entries for the card; tight puts Class and Type first. */
export function CardMenuItems(card, anchor, tight)
{
    const fields = tight
        ? [...menu.tightFields.map((fieldId) => tightItem(card, fieldId, anchor)), SEPARATOR_ENTRY]
        : [];
    return [...fields, autoNameItem(card), SEPARATOR_ENTRY, ...studioItems(card, anchor)];
}
