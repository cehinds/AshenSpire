// The Edit list modal: the options a card field offers, read from the page's own control, with a
// button that opens the Game rules view where the list is edited.
import menuData from './fieldMenuData.json' with { type: 'json' };
import {
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    ShowDialog,
} from '../dialogKit.js';
import { OpenGameRules } from './fieldMenuNavigation.js';
import { StudioText } from '../studioText.js';
import { TextGroup } from './kit/text.js';
import dialogConfig from './fieldListDialog.json' with { type: 'json' };

const dialogText = TextGroup(dialogConfig.textGroup);
const OPEN_VALUE = dialogConfig.openValue;
const CLOSE_VALUE = dialogConfig.closeValue;
const LIST_CLASS = dialogConfig.listClass;
const ROW_CLASS = dialogConfig.rowClass;
const VALUE_CLASS = dialogConfig.valueClass;

function optionRows(list)
{
    if (list.selectId)
    {
        return [...document.getElementById(list.selectId).options].map(option => ({
            value: option.value,
            label: option.textContent,
        }));
    }
    return list.options.map(option => ({
        value: option.value,
        label: StudioText(option.labelKey),
    }));
}

function rowElement(row)
{
    return Render({
        tag: 'li',
        className: ROW_CLASS,
    }, [
        Render({
            tag: 'span',
            textContent: row.label,
        }),
        Render({
            tag: 'span',
            className: VALUE_CLASS,
            textContent: row.value,
        }),
    ]);
}

function listElement(rows)
{
    if (!rows.length)
    {
        return RenderNote(dialogText.empty());
    }
    return Render({
        tag: 'ul',
        className: LIST_CLASS,
    }, rows.map(rowElement));
}

/** Opens the modal for one list id from fieldMenuData.json. */
export async function OpenFieldList(listId)
{
    const list = menuData.lists[listId];
    const dialog = RenderDialog([
        RenderHeading(StudioText(list.nameKey)),
        RenderNote(dialogText.note()),
        listElement(optionRows(list)),
        RenderActions([
            RenderButton({
                label: dialogText.close(),
                value: CLOSE_VALUE,
                validates: false,
            }),
            RenderButton({
                label: dialogText.open(),
                value: OPEN_VALUE,
                primary: true,
                validates: false,
            }),
        ]),
    ]);
    const { value } = await ShowDialog(dialog);
    if (value === OPEN_VALUE)
    {
        await OpenGameRules(list.section);
    }
}
