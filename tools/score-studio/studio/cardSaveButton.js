import { RefreshComponentActions } from './componentActions.js';
// The card editor's Save: lit while the selected card differs from the game's card file.
// Edits still auto-save to the temp draft; this writes only the selected card.
import { state, StudioUi } from './studioState.js';
import { PackCardChanges } from './packCardSave.js';
import { IsStudioPackCardId } from '../studioSaveFiles.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { Toast } from './toast.js';
import { GalleryKind } from '../workingContext.js';
import config from './cardSaveButton.json' with { type: 'json' };

const TextKey = config.textKeys;

function isUnsaved(cardId)
{
    return PackCardChanges().some(change => change.id === cardId);
}

/** True while this pack card has edits the game's card file does not hold yet. */
export function CardCanSave(cardId)
{
    return Boolean(cardId) && IsStudioPackCardId(cardId) && isUnsaved(cardId);
}

function paint(button, unsaved)
{
    const textKey = unsaved
        ? TextKey.save
        : TextKey.saved;
    const tipKey = unsaved
        ? TextKey.saveTip
        : TextKey.savedTip;
    button.textContent = StudioText(textKey);
    button.title = StudioText(tipKey);
    button.disabled = !unsaved;
    button.classList.toggle(config.dirtyClass, unsaved);
}

function createButton(onClick)
{
    const button = document.createElement(config.buttonTag);
    button.type = config.buttonType;
    button.id = config.buttonId;
    button.className = config.buttonClass;
    button.addEventListener(DomEvent.Click, onClick);
    return button;
}

class CardSaveButton
{
    #button;
    #save;
    #saving = false;

    constructor(button, save, menuHost)
    {
        this.#button = button;
        this.#save = save;
        this.menuHost = menuHost;
    }

    isSaving()
    {
        return this.#saving;
    }

    refresh()
    {
        StudioUi.cardEditorDockUi?.refreshActions?.();
        RefreshComponentActions();
        if (this.#saving)
        {
            return;
        }
        const cardId = state.selectedCardId;
        const onCards = StudioUi.activeGallery === GalleryKind.Cards;
        const savable = onCards && Boolean(cardId) && IsStudioPackCardId(cardId);
        this.#button.hidden = !savable;
        this.menuHost.hidden = !savable;
        if (savable)
        {
            paint(this.#button, isUnsaved(cardId));
        }
    }

    async run()
    {
        if (this.#saving)
        {
            return;
        }
        this.#saving = true;
        StudioUi.cardEditorDockUi?.refreshActions?.();
        RefreshComponentActions();
        this.#button.disabled = true;
        this.#button.textContent = StudioText(TextKey.saving);
        try
        {
            await this.#save();
        }
        catch (error)
        {
            Toast(StudioText(TextKey.failed, { message: error.message }));
        }
        finally
        {
            this.#saving = false;
            this.refresh();
        }
    }
}

/** Puts the Save button after the card name bar; deps.save is File > Save. */
export function InitCardSaveButton(deps)
{
    const anchor = document.getElementById(config.anchorId)?.parentElement;
    if (!anchor)
    {
        return null;
    }
    let ui = null;
    const button = createButton(() => ui.run());
    const menuHost = document.createElement(config.menuHostTag);
    menuHost.id = config.menuHostId;
    menuHost.className = config.menuHostClass;
    ui = new CardSaveButton(button, deps.save, menuHost);
    anchor.after(button);
    button.after(menuHost);
    ui.refresh();
    return ui;
}
