// The open deck's header: Save, Test deck, the class it belongs to and the active-list switch.
// Every edit goes through the workspace's mutateDeck, so a built-in list is copied first.
import headerTable from './deckHeader.json' with { type: 'json' };
import { deckCatalogOptions } from './deckCatalog.js';
import { StudioText } from './studioText.js';
import {
    DomEvent,
    InputType,
    DomAttr,
} from './studio/kit/dom.js';

const {
    ids,
    classes,
} = headerTable;
const TextKey = Object.freeze({
    save: 'gallery.deckHeader.save',
    saved: 'gallery.deckHeader.saved',
    saveTip: 'gallery.deckHeader.saveTip',
    savedTip: 'gallery.deckHeader.savedTip',
    saving: 'gallery.deckHeader.saving',
    saveFailed: 'gallery.deckHeader.saveFailed',
    test: 'gallery.deckHeader.test',
    testTip: 'gallery.deckHeader.testTip',
    classLabel: 'gallery.deckHeader.classLabel',
    noClass: 'gallery.deckHeader.noClass',
    active: 'gallery.deckHeader.active',
    activeTip: 'gallery.deckHeader.activeTip',
});
const Tag = Object.freeze({
    div: 'div',
    button: 'button',
    label: 'label',
    select: 'select',
    option: 'option',
    input: 'input',
    span: 'span',
});

function renderNode(documentRef, tag, className = '')
{
    const node = documentRef.createElement(tag);
    node.className = className;
    return node;
}

function renderButton(documentRef, id, className)
{
    const button = renderNode(documentRef, Tag.button, className);
    button.type = Tag.button;
    button.id = id;
    return button;
}

export class DeckHeader
{
    #ctx;
    #document;
    #deckId = null;
    #saving = false;
    #saveButton;
    #testButton;
    #classSelect;
    #activeBox;

    /** ctx: mutateDeck, isUnsaved, save, testDeck, toast, and document in tests. */
    constructor(ctx)
    {
        this.#ctx = ctx;
        this.#document = ctx.document || globalThis.document;
        this.element = renderNode(this.#document, Tag.div, classes.header);
        this.element.append(this.#renderButtons(), this.#renderFields());
    }

    #renderButtons()
    {
        const row = renderNode(this.#document, Tag.div, classes.row);
        this.#saveButton = renderButton(
            this.#document,
            ids.save,
            `${classes.button} ${classes.save}`,
        );
        this.#saveButton.addEventListener(DomEvent.Click, () => this.#run());
        this.#testButton = renderButton(this.#document, ids.test, classes.button);
        this.#testButton.textContent = StudioText(TextKey.test);
        this.#testButton.title = StudioText(TextKey.testTip);
        this.#testButton.addEventListener(DomEvent.Click, () => this.#ctx.testDeck(this.#deckId));
        row.append(this.#saveButton, this.#testButton);
        return row;
    }

    #renderFields()
    {
        const row = renderNode(this.#document, Tag.div, classes.row);
        this.#classSelect = renderNode(this.#document, Tag.select, classes.field);
        this.#classSelect.id = ids.class;
        this.#classSelect.title = StudioText(TextKey.classLabel);
        this.#classSelect.setAttribute(DomAttr.ariaLabel, StudioText(TextKey.classLabel));
        this.#classSelect.addEventListener(DomEvent.Change, () => this.#assignClass());
        const activeLabel = renderNode(this.#document, Tag.label, classes.field);
        activeLabel.title = StudioText(TextKey.activeTip);
        this.#activeBox = this.#document.createElement(Tag.input);
        this.#activeBox.type = InputType.checkbox;
        this.#activeBox.id = ids.active;
        this.#activeBox.addEventListener(DomEvent.Change, () => this.#setActive());
        const text = this.#document.createElement(Tag.span);
        text.textContent = StudioText(TextKey.active);
        activeLabel.append(this.#activeBox, text);
        row.append(this.#classSelect, activeLabel);
        return row;
    }

    #fillClasses(state, selectedId)
    {
        const none = this.#document.createElement(Tag.option);
        none.value = headerTable.noClassValue;
        none.textContent = StudioText(TextKey.noClass);
        const options = deckCatalogOptions(state)
            .filter(row => row.id.startsWith(headerTable.classDeckPrefix))
            .map((row) =>
            {
                const option = this.#document.createElement(Tag.option);
                option.value = row.id.slice(headerTable.classDeckPrefix.length);
                option.textContent = row.name;
                return option;
            });
        this.#classSelect.replaceChildren(none, ...options);
        this.#classSelect.value = selectedId || headerTable.noClassValue;
    }

    /** Repaints from the open deck; the header hides when no deck can be edited. */
    refresh(deck, state)
    {
        this.#deckId = deck?.id ?? null;
        this.element.hidden = !deck;
        if (!deck)
        {
            return;
        }
        this.#fillClasses(state, deck.assignedClassId);
        this.#activeBox.checked = Boolean(deck.isActiveDeckList);
        this.#paintSave();
    }

    /** Repaints the Save button alone. */
    refreshSave()
    {
        this.#paintSave();
    }

    #paintSave()
    {
        if (this.#saving)
        {
            return;
        }
        const unsaved = this.#ctx.isUnsaved();
        this.#saveButton.textContent = StudioText(unsaved
            ? TextKey.save
            : TextKey.saved);
        this.#saveButton.title = StudioText(unsaved
            ? TextKey.saveTip
            : TextKey.savedTip);
        this.#saveButton.disabled = !unsaved;
        this.#saveButton.classList.toggle(classes.dirty, unsaved);
    }

    async #run()
    {
        this.#saving = true;
        this.#saveButton.disabled = true;
        this.#saveButton.textContent = StudioText(TextKey.saving);
        try
        {
            await this.#ctx.save();
        }
        catch (error)
        {
            this.#ctx.toast?.(StudioText(
                TextKey.saveFailed,
                { message: error.message },
            ));
        }
        finally
        {
            this.#saving = false;
            this.#paintSave();
        }
    }

    #assignClass()
    {
        const classId = this.#classSelect.value || null;
        this.#ctx.mutateDeck(
            this.#deckId,
            (decks, id) => decks.map(deck => deck.id === id
                ? {
                    ...deck,
                    assignedClassId: classId,
                }
                : deck
            ),
        );
    }

    #setActive()
    {
        const makeActive = this.#activeBox.checked;
        this.#ctx.mutateDeck(
            this.#deckId,
            (decks, id) => decks.map(deck => ({
                ...deck,
                isActiveDeckList: makeActive && deck.id === id,
            })),
        );
    }
}
