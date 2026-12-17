// Default deck rules: the Deck rules block over the defaults in deckRules.json, in a modal, saved
// through the content API. A saved change shows at once in every deck's block and warnings.
import rulesTable from './deckRules.json' with { type: 'json' };
import contentApiConfig from './contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from './contentEditor/contentApi.js';
import {
    DialogValues,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    ShowDialog,
} from './dialogKit.js';
import { DefaultRules } from './deckRules.js';
import { DefaultsFileText, RulesOver } from './deckRulesModel.js';
import { CreateDeckRulesSection } from './deckRulesSection.js';
import { StudioText } from './studioText.js';
import { isLocalServer } from './studio/studioEnv.js';
import { DomEvent, InputType } from './studio/kit/dom.js';

const { save } = rulesTable;
const TEXT_ROOT = 'gallery.deckRules';
const RESET_SAVED_KEY = `${TEXT_ROOT}.resetSavedTip`;
const ENTER_KEY = 'Enter';
const INPUT_TAG = 'INPUT';
const api = new ContentApi(contentApiConfig);

function words(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

// Enter in a number box commits it (the change event) instead of submitting the form and closing.
function keepEnterInField(event)
{
    if (event.key !== ENTER_KEY || event.target.tagName !== INPUT_TAG)
    {
        return;
    }
    event.preventDefault();
    event.target.blur();
}

class DefaultsDialog
{
    #options;
    #fileText;
    #saved;
    #draft = {};
    #section;
    #saveButton;

    constructor(options, fileText)
    {
        this.#options = options;
        this.#fileText = fileText;
        this.#saved = JSON.parse(fileText).defaults;
        this.#section = CreateDeckRulesSection({
            document: options.document,
            rarities: options.rarities,
            classOptions: options.classOptions,
            classLabel: options.classLabel,
            baseline: () => this.#saved,
            resetTipKey: RESET_SAVED_KEY,
            summaryText: () => words('defaultsHeading'),
            change: (own) =>
            {
                this.#draft = own;
                this.#paint();
            },
        });
    }

    #paint()
    {
        this.#section.paint({ rules: this.#draft }, []);
        this.#saveButton.disabled = Object.keys(this.#draft).length === 0;
    }

    async #save(dialog)
    {
        const rules = RulesOver(this.#saved, this.#draft);
        const text = DefaultsFileText(this.#fileText, rules, save.indent);
        try
        {
            await api.SaveFile(save.path, text, this.#fileText);
        }
        catch (error)
        {
            this.#options.toast(words('defaultsFailed', { error: error.message }));
            return;
        }
        Object.assign(DefaultRules(), rules);
        this.#options.toast(words('defaultsSaved'));
        this.#options.changed?.();
        dialog.close();
    }

    /** Opens the modal; resolves when it closes. */
    show()
    {
        this.#saveButton = RenderButton({
            label: words('defaultsSave'),
            value: DialogValues.save,
            primary: true,
        });
        this.#saveButton.type = InputType.button;
        const cancel = RenderButton({
            label: words('defaultsCancel'),
            value: DialogValues.cancel,
            validates: false,
        });
        const dialog = RenderDialog([
            RenderHeading(words('defaultsHeading')),
            RenderNote(words('defaultsNote')),
            this.#section.element,
            RenderActions([cancel, this.#saveButton]),
        ]);
        this.#saveButton.addEventListener(DomEvent.Click, () => this.#save(dialog));
        dialog.addEventListener(DomEvent.KeyDown, event => keepEnterInField(event));
        this.#section.element.open = true;
        this.#paint();
        return ShowDialog(dialog);
    }
}

/**
 * options: document, rarities, classOptions, classLabel, toast and changed (runs after a save).
 * Opens the defaults in a modal; off the local Studio it only says they cannot be saved there.
 */
export async function OpenDefaultDeckRules(options)
{
    if (!isLocalServer)
    {
        options.toast(words('defaultsOffline'));
        return;
    }
    try
    {
        await new DefaultsDialog(options, await api.ReadFile(save.path)).show();
    }
    catch (error)
    {
        options.toast(words('defaultsFailed', { error: error.message }));
    }
}
