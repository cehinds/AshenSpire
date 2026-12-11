// Keeps the rules text box settings the card faces read in step with the Card text box section
// as it edits them, then draws the gallery and the inspector again.
import config from './cardTextBoxSync.json' with { type: 'json' };
import { ApplyCardTextBox } from './cardTextBoxApply.js';
import { SetRulesTextBoxPreview, SetTextRulesPreview } from '../engineAdapter.js';
import { state } from './studioState.js';
import { RegisterFieldSourceResolver } from '../contentEditor/formKit/fieldSource.js';
import { TextFieldSource } from './textRuleSource.js';
import { RedrawGallery } from './workspace/gallery/galleryGrid.js';
import { RedrawInspector } from './workspace/inspector/inspectorRedraw.js';
import { IsFitFrozen, OnFitThaw } from './fitFreeze.js';

const setters = {
    setTextBox: SetRulesTextBoxPreview,
    setTextRules: SetTextRulesPreview,
};

let redrawOnThaw = false;

function applyTexts(texts)
{
    return ApplyCardTextBox(texts, setters);
}

function onContentSync(event)
{
    const files = event?.detail?.files ?? [];
    const texts = new Map(files.map((file) => [file.path, file.text]));
    if (!applyTexts(texts))
    {
        return;
    }
    // A frozen fit redraws once on release, so the text does not step while a box is dragged.
    if (IsFitFrozen())
    {
        redrawOnThaw = true;
        return;
    }
    RedrawGallery();
    RedrawInspector();
}

/** Applies the open project's saved text layout draft; call when a project loads. */
export function SyncCardTextBoxFromDraft()
{
    applyTexts(new Map(Object.entries(state.gameContent ?? {})));
}

/** Starts following the text box settings; later calls do nothing. */
export function InstallCardTextBoxSync()
{
    RegisterFieldSourceResolver(config.sectionId, TextFieldSource);
    OnFitThaw(() =>
    {
        if (!redrawOnThaw)
        {
            return;
        }
        redrawOnThaw = false;
        RedrawGallery();
        RedrawInspector();
    });
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
