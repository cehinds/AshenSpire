// The Promote… modal: the deployed lists as foldable rows with checkboxes, each showing the repo
// file it would be written to. Resolves the checked list ids, or null when cancelled.
import promoteConfig from './deployPromote.json' with { type: 'json' };
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import {
    EntryName,
    TargetPath,
} from './deployListsSource.js';
import {
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    ShowDialog,
} from '../dialogKit.js';
import {
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    classes: Classes,
    fields: Fields,
} = promoteConfig;
const PromoteWords = Words.promote;

function renderEntries(list)
{
    return Render(
        {
            tag: DomTag.UnorderedList,
            className: Classes.entries,
        },
        list.entries.map(entry => Render({
            tag: DomTag.ListItem,
            textContent: EntryName(list.kind, entry),
        })),
    );
}

function renderSummary(list, routeTable)
{
    const check = Render({
        tag: DomTag.Input,
        type: InputType.checkbox,
        name: Fields.list,
        value: list.id,
        checked: true,
    });
    return Render(
        {
            tag: DomTag.Summary,
            className: Classes.summary,
        },
        [
            check,
            Render({
                tag: DomTag.Span,
                textContent: list.name,
            }),
            Render({
                tag: DomTag.Span,
                className: Classes.meta,
                textContent: DeployPluralText(PromoteWords.entries, list.entries.length),
            }),
            Render({
                tag: DomTag.Span,
                className: Classes.meta,
                textContent: TargetPath(list.kind, routeTable),
            }),
        ],
    );
}

function renderRow(list, routeTable)
{
    return Render(
        {
            tag: DomTag.Details,
            className: Classes.row,
        },
        [
            renderSummary(list, routeTable),
            renderEntries(list),
        ],
    );
}

function renderButtons(hasLists)
{
    const cancel = RenderButton({
        label: DeployText(PromoteWords.cancel),
        value: DialogValues.cancel,
        validates: false,
    });
    return RenderActions(hasLists
        ? [
            cancel,
            RenderButton({
                label: DeployText(PromoteWords.confirm),
                value: DialogValues.ok,
                primary: true,
            }),
        ]
        : [cancel]);
}

/** `lists` are the deployed lists as { id, kind, name, entries }; `routeTable` gives the paths. */
export async function AskPromote(lists, routeTable)
{
    const body = lists.length
        ? lists.map(list => renderRow(list, routeTable))
        : [RenderNote(DeployText(PromoteWords.nothing))];
    const dialog = RenderDialog([
        RenderHeading(DeployText(PromoteWords.title)),
        RenderNote(DeployText(PromoteWords.note)),
        ...body,
        renderButtons(lists.length > 0),
    ]);
    const { value, formData } = await ShowDialog(dialog);
    return value === DialogValues.ok
        ? formData.getAll(Fields.list)
        : null;
}
