// File > Import / export…: one dense row per config, each action clicking the control the Studio
// already has. The rows come from importExportUi.json, so a new config is a new table row.
import exportTable from './importExportUi.json' with { type: 'json' };
import {
    CloseDialogOf,
    DialogClasses,
    DialogEvents,
    DialogInputTypes,
    DialogTags,
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    ShowDialog,
} from './dialogKit.js';
import { StudioText } from './studioText.js';
import { StudioUi } from './studio/studioState.js';
import { ShowGameRulesSection } from './studio/gameRulesHost.js';
import {
    ExportCurrentContentJson,
    ImportCurrentContentJson,
} from './contentEditor/contentEditor.js';

function text(key)
{
    return StudioText(`${exportTable.textBase}.${key}`);
}

// A control the page hides (a game write in another project, or online) gets no button.
function isUnavailable(action)
{
    const ids = action.click ?? [];
    return ids.some((id) => document.getElementById(id)?.classList.contains(
        exportTable.hiddenClass,
    ));
}

function renderActionButton(action)
{
    const button = Render({
        tag: DialogTags.button,
        type: DialogInputTypes.button,
        className: exportTable.smallButtonClass,
        textContent: text(`actions.${action.textKey}.label`),
        title: text(`actions.${action.textKey}.hover`),
    });
    return button;
}

function renderRow(row, actions)
{
    const label = Render({
        tag: DialogTags.span,
        className: DialogClasses.rowName,
        textContent: text(`rows.${row.id}.label`),
    });
    const buttons = Render({
        tag: DialogTags.div,
        className: exportTable.actionsClass,
    }, actions.map((entry) => entry.button));
    return Render({
        tag: DialogTags.div,
        className: exportTable.rowClass,
        title: text(`rows.${row.id}.hover`),
    }, [
        label,
        buttons,
    ]);
}

export class ImportExportUi
{
    #projectUi;

    // projectUi gives the project file row its Export method.
    constructor({ projectUi })
    {
        this.#projectUi = projectUi;
    }

    async Open()
    {
        const dialog = this.#renderDialog();
        await ShowDialog(dialog);
    }

    #run(action)
    {
        if (action.projectUi)
        {
            this.#projectUi()[action.projectUi]();
            return;
        }
        if (action.studioUi)
        {
            StudioUi[action.studioUi.ui]?.[action.studioUi.method]();
            return;
        }
        if (action.contentSection)
        {
            this.#runContentSection(action.contentSection);
            return;
        }
        for (const id of action.click)
        {
            document.getElementById(id)?.click();
        }
        if (action.focus)
        {
            document.getElementById(action.focus)?.focus();
        }
    }

    async #runContentSection({ id, method })
    {
        await ShowGameRulesSection(id);
        const methods = exportTable.contentSectionMethods;
        if (method === methods.export)
        {
            ExportCurrentContentJson();
            return;
        }
        if (method === methods.import)
        {
            ImportCurrentContentJson();
        }
    }

    #renderDialog()
    {
        const rows = exportTable.rows.map((row) => this.#renderConfigRow(row));
        const dialog = RenderDialog([
            RenderHeading(text('heading')),
            ...rows,
            RenderActions([
                RenderButton({
                    label: text('close'),
                    value: DialogValues.cancel,
                }),
            ]),
        ]);
        return dialog;
    }

    #renderConfigRow(row)
    {
        const actions = row.actions
            .filter((action) => !isUnavailable(action))
            .map((action) =>
            {
                const button = renderActionButton(action);
                button.addEventListener(DialogEvents.click, () =>
                {
                    CloseDialogOf(button);
                    this.#run(action);
                });
                return {
                    action,
                    button,
                };
            });
        return renderRow(row, actions);
    }
}
