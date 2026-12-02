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
    RenderNote,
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
    ComputeDeckStats,
    ImportDeckBundle,
} from './deckActions.js';
import { RuleBreakText } from './deckRulesUi.js';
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

function renderRenameDeckDialog(currentName)
{
    return RenderDialog([
        RenderHeading(text('renameDeckDialog.heading')),
        RenderNameField({
            name: fields.name,
            label: text('newDeckDialog.nameLabel'),
            placeholder: text('newDeckDialog.namePlaceholder'),
            value: currentName,
        }),
        renderCancelAndConfirm(text('renameDeckDialog.save')),
    ]);
}

function renderStatChips(labelKey, entries)
{
    const { statsClasses } = fileTable;
    const items = entries.length
        ? entries.map((content) => Render({
            tag: DialogTags.span,
            className: statsClasses.chip,
            textContent: content,
        }))
        : [
            Render({
                tag: DialogTags.span,
                className: statsClasses.chip,
                textContent: text('deckStatsDialog.empty'),
            }),
        ];
    return Render({
        tag: DialogTags.div,
        className: statsClasses.section,
    }, [
        Render({
            tag: DialogTags.div,
            className: statsClasses.label,
            textContent: text(labelKey),
        }),
        Render({
            tag: DialogTags.div,
            className: statsClasses.chips,
        }, items),
    ]);
}

function renderStatsWarnings(state, ruleBreaks)
{
    const {
        listTags,
        statsClasses,
    } = fileTable;
    const classLabel = (classId) => resolveStudioDeck(
        state,
        `${fileTable.classDeckPrefix}${classId}`,
    )?.name ?? classId;
    const content = ruleBreaks.length
        ? Render({
            tag: listTags.list,
            className: statsClasses.warnings,
        }, ruleBreaks.map((item) => Render({
            tag: listTags.item,
            textContent: RuleBreakText(item, classLabel),
        })))
        : RenderNote(text('deckStatsDialog.noWarnings'));
    return Render({
        tag: DialogTags.div,
        className: statsClasses.section,
    }, [
        Render({
            tag: DialogTags.div,
            className: statsClasses.label,
            textContent: text('deckStatsDialog.warnings'),
        }),
        content,
    ]);
}

function renderStatsDialog(
    state,
    deck,
    stats,
)
{
    const curveEntries = stats.costCurve
        .map((count, cost) => count
            ? text('deckStatsDialog.costBucket', { cost, count })
            : null)
        .filter(Boolean);
    const typeEntries = Object.entries(stats.byType).map(([label, count]) =>
        text('deckStatsDialog.countItem', { label, count }));
    const rarityEntries = Object.entries(stats.byRarity).map(([label, count]) =>
        text('deckStatsDialog.countItem', { label, count }));
    return RenderDialog([
        RenderHeading(text('deckStatsDialog.heading', { name: deck.name })),
        RenderNote(text('deckStatsDialog.summary', {
            total: stats.totalCards,
            unique: stats.uniqueCards,
            avgCp: stats.averageCp,
        })),
        renderStatChips('deckStatsDialog.costCurve', curveEntries),
        renderStatChips('deckStatsDialog.types', typeEntries),
        renderStatChips('deckStatsDialog.rarities', rarityEntries),
        renderStatsWarnings(state, stats.ruleBreaks),
        RenderActions([
            RenderButton({
                label: text('deckStatsDialog.close'),
                value: DialogValues.cancel,
                primary: true,
            }),
        ]),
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

    async OpenRename()
    {
        const open = this.#activeDeck();
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        const { value, formData } = await this.#dialogs.show(renderRenameDeckDialog(open.name));
        if (value !== DialogValues.create)
        {
            return;
        }
        const nextName = String(formData.get(fields.name) || '').trim();
        if (!nextName)
        {
            return;
        }
        this.#ctx.workspace.renameDeck(open.id, nextName);
        this.#ctx.toast(text('toast.renamed', { name: nextName }));
    }

    async OpenDelete()
    {
        const open = this.#activeDeck();
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        if (open.readOnly)
        {
            this.#ctx.toast(text('toast.cannotDeleteBuiltIn'));
            return;
        }
        await this.#ctx.workspace.deleteDeck(open.id);
    }

    OpenImport()
    {
        const input = Render({
            tag: DialogTags.input,
            type: DialogInputTypes.file,
            accept: fileTable.importAccept,
            hidden: true,
        });
        input.addEventListener(DialogEvents.change, async () =>
        {
            const file = input.files?.[0];
            input.remove();
            if (!file)
            {
                return;
            }
            try
            {
                const rawText = await file.text();
                const imported = ImportDeckBundle(this.#ctx.state, rawText);
                this.#ctx.showDecksView();
                this.#ctx.workspace.adoptImportedDeck(imported);
                this.#ctx.toast(text('toast.imported', { name: imported.deck.name }));
            }
            catch (error)
            {
                await this.#ctx.notify(text('toast.importFailed', { message: error.message }));
            }
        });
        document.body.append(input);
        input.click();
    }

    ExportDeck()
    {
        const open = this.#activeDeck();
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        this.#ctx.workspace.exportDeck(open.id);
    }

    async OpenStats()
    {
        const open = this.#activeDeck();
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        const stats = ComputeDeckStats(
            this.#ctx.state,
            open,
            this.#ctx.scoreCard,
        );
        await this.#dialogs.show(renderStatsDialog(
            this.#ctx.state,
            open,
            stats,
        ));
    }

    TestDeck()
    {
        const open = this.#activeDeck();
        if (!open)
        {
            this.#ctx.toast(text('saveDeckAsDialog.noDeck'));
            return;
        }
        this.#ctx.workspace.testDeck(open.id);
    }

    /** Updates Deck menu item enabled states from the open deck and save status. */
    refresh()
    {
        const item = document.getElementById(fileTable.saveItemId);
        if (item)
        {
            item.disabled = !this.#ctx.isDecksUnsaved();
        }
        const open = this.#activeDeck();
        const hasDeck = Boolean(open);
        for (const id of [
            fileTable.renameItemId,
            fileTable.exportItemId,
            fileTable.statsItemId,
            fileTable.testItemId,
        ])
        {
            const button = document.getElementById(id);
            if (button)
            {
                button.disabled = !hasDeck;
            }
        }
        const deleteButton = document.getElementById(fileTable.deleteItemId);
        if (deleteButton)
        {
            deleteButton.disabled = !hasDeck || Boolean(open.readOnly);
        }
    }

    #activeDeck()
    {
        const deck = resolveStudioDeck(this.#ctx.state, this.#ctx.activeDeckId());
        return deck && deck.kind !== fileTable.copyDeckKind
            ? deck
            : null;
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
