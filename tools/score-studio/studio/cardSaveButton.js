// The card editor's Save: lit while the selected card differs from the game's card file.
// Edits still auto-save to the temp draft; this writes them, as File > Save does.
import { state } from './studioState.js';
import { PackCardChanges } from './packCardSave.js';
import { IsStudioPackCardId } from '../studioSaveFiles.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import config from './cardSaveButton.json' with { type: 'json' };

const TextKey = config.textKeys;

function isUnsaved(cardId)
{
    return PackCardChanges().some(change => change.id === cardId);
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

    constructor(button, save)
    {
        this.#button = button;
        this.#save = save;
    }

    refresh()
    {
        if (this.#saving)
        {
            return;
        }
        const cardId = state.selectedCardId;
        const savable = Boolean(cardId) && IsStudioPackCardId(cardId);
        this.#button.hidden = !savable;
        if (savable)
        {
            paint(this.#button, isUnsaved(cardId));
        }
    }

    async run()
    {
        this.#saving = true;
        this.#button.disabled = true;
        this.#button.textContent = StudioText(TextKey.saving);
        try
        {
            await this.#save();
        }
        finally
        {
            this.#saving = false;
            this.refresh();
        }
    }
}

/** Puts the Save button beside the card options menu; deps.save is File > Save. */
export function InitCardSaveButton(deps)
{
    const anchor = document.getElementById(config.anchorId)?.parentElement;
    if (!anchor)
    {
        return null;
    }
    let ui = null;
    const button = createButton(() => ui.run());
    ui = new CardSaveButton(button, deps.save);
    anchor.before(button);
    ui.refresh();
    return ui;
}
