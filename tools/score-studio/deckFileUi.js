// The Deck menu's dialogs: New deck, Open deck and Save deck as, and the Save deck state.
// Each one only asks; the deck lists come from deckFileActions.js and the workspace commits them.
import fileTable from './deckFile.json' with { type: 'json' };
import {
    CloseDialogOf,
    DialogClasses,
    DialogEvents,
    DialogInputTypes,
    DialogSelectors,
    DialogTags,
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    RenderRadioChoice,
    RenderSelectField,
    ShowDialog,
} from './dialogKit.js';
import {
    DeckSource,
    NewDeckFrom,
    SaveDeckAs,
} from './deckFileActions.js';
import {
    deckCatalogOptions,
    resolveStudioDeck,
} from './deckCatalog.js';
import { StudioText } from './studioText.js';

const { fields } = fileTable;

function text(key, tokens)
{
    return StudioText(`fileMenu.${key}`, tokens);
}

function classOptions(state)
{
    const classes = deckCatalogOptions(state)
        .filter((row) => row.id.startsWith(fileTable.classDeckPrefix))
        .map((row) => ({
            value: row.id.slice(fileTable.classDeckPrefix.length),
            label: row.name,
        }));
    return [
        {
            value: fileTable.noClassValue,
            label: text('newDeckDialog.noClass'),
        },
        ...classes,
    ];
}

function deckOptions(state)
{
    return deckCatalogOptions(state).map((row) => ({
        value: row.id,
        label: row.name,
    }));
}

function sourceChoices(selectionCount)
{
    const selectionReason = selectionCount
        ? ''
        : text('newDeckDialog.selectionNone');
    return [
        RenderRadioChoice({
            name: fields.source,
            value: DeckSource.blank,
            label: text('newDeckDialog.blank'),
            checked: true,
        }),
        RenderRadioChoice({
            name: fields.source,
            value: DeckSource.selection,
            label: text('newDeckDialog.selection'),
            disabledReason: selectionReason,
        }),
        RenderRadioChoice({
            name: fields.source,
            value: DeckSource.copy,
            label: text('newDeckDialog.copy'),
        }),
    ];
}

function renderSources(selectionCount)
{
    const legend = Render({
        tag: DialogTags.legend,
        textContent: text('newDeckDialog.sourceLegend'),
    });
    return Render({
        tag: DialogTags.fieldset,
        className: DialogClasses.templates,
    }, [
        legend,
        ...sourceChoices(selectionCount),
    ]);
}

function renderCancelAndConfirm(confirmLabel)
{
    return RenderActions([
        RenderButton({
            label: text('newDeckDialog.cancel'),
            value: DialogValues.cancel,
            validates: false,
        }),
        RenderButton({
            label: confirmLabel,
            value: DialogValues.create,
            primary: true,
        }),
    ]);
}

function renderNewDeckDialog(state, selectionCount)
{
    const copyField = RenderSelectField({
        name: fields.copyDeckId,
        label: text('newDeckDialog.copyLabel'),
        options: deckOptions(state),
    });
    return RenderDialog([
        RenderHeading(text('newDeckDialog.heading')),
        RenderNameField({
            name: fields.name,
            label: text('newDeckDialog.nameLabel'),
            placeholder: text('newDeckDialog.namePlaceholder'),
        }),
        RenderSelectField({
            name: fields.classId,
            label: text('newDeckDialog.classLabel'),
            options: classOptions(state),
        }),
        renderSources(selectionCount),
        copyField,
        renderCancelAndConfirm(text('newDeckDialog.create')),
    ]);
}

function renderSaveAsDialog(copyName)
{
    return RenderDialog([
        RenderHeading(text('saveDeckAsDialog.heading')),
        RenderNameField({
            name: fields.name,
            label: text('newDeckDialog.nameLabel'),
            placeholder: text('newDeckDialog.namePlaceholder'),
            value: copyName,
        }),
        renderCancelAndConfirm(text('saveDeckAsDialog.save')),
    ]);
}

function classNameOf(state, deck)
{
    if (!deck.assignedClassId)
    {
        return '';
    }
    const match = deckCatalogOptions(state)
        .find((row) => row.id === `${fileTable.classDeckPrefix}${deck.assignedClassId}`);
    return match?.name ?? '';
}

function rowMeta(state, option)
{
    const deck = resolveStudioDeck(state, option.id);
    const className = classNameOf(state, deck);
    return className
        ? text('openDeckDialog.rowMetaClass', {
            count: option.cardCount,
            class: className,
        })
        : text('openDeckDialog.rowMeta', { count: option.cardCount });
}

function renderDeckRow(state, option)
{
    const name = Render({
        tag: DialogTags.span,
        className: DialogClasses.rowName,
        textContent: option.name,
    });
    const meta = Render({
        tag: DialogTags.span,
        className: DialogClasses.rowMeta,
        textContent: rowMeta(state, option),
    });
    const row = Render({
        tag: DialogTags.button,
        type: DialogInputTypes.button,
        className: DialogClasses.row,
        title: option.readOnly
            ? text('openDeckDialog.builtIn')
            : text('openDeckDialog.custom'),
    }, [
        name,
        meta,
    ]);
    row.dataset[fileTable.dataKey] = option.id;
    return row;
}

function renderOpenDeckDialog(state)
{
    const options = deckCatalogOptions(state);
    const list = Render({
        tag: DialogTags.div,
        className: DialogClasses.list,
    }, options.map((option) => renderDeckRow(state, option)));
    if (!options.length)
    {
        list.textContent = text('openDeckDialog.empty');
    }
    return {
        list,
        dialog: RenderDialog([
            RenderHeading(text('openDeckDialog.heading')),
            list,
            RenderActions([
                RenderButton({
                    label: text('openDeckDialog.close'),
                    value: DialogValues.cancel,
                }),
            ]),
        ]),
    };
}

export class DeckFileUi
{
    #ctx;
    #dialogs;

    // ctx: state, workspace (adoptDeck, open), selectedCardIds(), activeDeckId(), showDecksView(),
    // save(), isDecksUnsaved(), toast(text), notify(text); dialogs swaps the dialog parts in tests.
    constructor(ctx, dialogs = {
        renderNew: renderNewDeckDialog,
        renderSaveAs: renderSaveAsDialog,
        show: ShowDialog,
    })
    {
        this.#ctx = ctx;
        this.#dialogs = dialogs;
    }

    async OpenNew()
    {
        const state = this.#ctx.state;
        const selectedIds = [...this.#ctx.selectedCardIds()];
        const dialog = this.#dialogs.renderNew(state, selectedIds.length);
        const { value, formData } = await this.#dialogs.show(dialog);
        if (value !== DialogValues.create)
        {
            return;
        }
        await this.#adoptOrNotify(() => NewDeckFrom(state, {
            name: formData.get(fields.name),
            classId: formData.get(fields.classId),
            source: formData.get(fields.source),
            copyDeckId: formData.get(fields.copyDeckId),
            selectedIds,
        }));
    }

    async OpenSaveAs()
    {
        const state = this.#ctx.state;
        const open = resolveStudioDeck(state, this.#ctx.activeDeckId());
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        const copyName = text('saveDeckAsDialog.copyName', { name: open.name });
        const dialog = this.#dialogs.renderSaveAs(copyName);
        const { value, formData } = await this.#dialogs.show(dialog);
        if (value !== DialogValues.create)
        {
            return;
        }
        await this.#adoptOrNotify(() => SaveDeckAs(state, open.id, formData.get(fields.name)));
    }

    async OpenOpen()
    {
        const { list, dialog } = renderOpenDeckDialog(this.#ctx.state);
        list.addEventListener(DialogEvents.click, (event) =>
        {
            const row = event.target.closest(DialogSelectors.row);
            const id = row?.dataset[fileTable.dataKey];
            if (!id)
            {
                return;
            }
            CloseDialogOf(row);
            this.#ctx.showDecksView();
            this.#ctx.workspace.open(id);
        });
        await ShowDialog(dialog);
    }

    SaveDeck()
    {
        return this.#ctx.save();
    }

    /** Enables File > Save deck only while the decks differ from the saved decks file. */
    refresh()
    {
        const item = document.getElementById(fileTable.saveItemId);
        if (item)
        {
            item.disabled = !this.#ctx.isDecksUnsaved();
        }
    }

    // A deck that cannot be made (a missing source) shows a modal instead of vanishing.
    async #adoptOrNotify(makeDeck)
    {
        try
        {
            this.#adopt(makeDeck());
        }
        catch (error)
        {
            await this.#ctx.notify(error.message);
        }
    }

    #adopt(created)
    {
        this.#ctx.showDecksView();
        this.#ctx.workspace.adoptDeck(created);
        this.#ctx.toast(text('toast.created', { name: created.deck.name }));
    }
}
