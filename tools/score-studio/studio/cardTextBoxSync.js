// Keeps the rules text box settings the card faces read in step with the Card text box section
// as it edits them, then draws the gallery and the inspector again.
import config from './cardTextBoxSync.json' with { type: 'json' };
import { ApplyCardTextBox } from './cardTextBoxApply.js';
import {
    MigrateTextRules,
    RulesInForce,
    SetRulesTextBoxPreview,
    SetTextRulesPreview,
} from '../engineAdapter.js';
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

// The rules text's own size, which the older size multiples scale; a drawn card knows it best.
function baseSizePx()
{
    const { baseSelector, baseKey, fallbackBasePx } = config.migrate;
    const drawn = Number(document.querySelector(baseSelector)?.dataset?.[baseKey]);

    return drawn > 0
        ? drawn
        : fallbackBasePx;
}

// Turns the draft's size multiples into sizes in the project unit, so the text keeps its look.
function migrateDraftSizes()
{
    const { file, rootKey } = config.migrate;
    const key = file + config.keyJoin + rootKey;
    const stored = state.gameContent?.[key];
    const isText = typeof stored === config.stringType;
    const art = isText
        ? JSON.parse(stored)
        : stored;
    if (!art?.textRules)
    {
        return;
    }
    const { sizeUnits } = RulesInForce();
    const moved = MigrateTextRules(art.textRules, baseSizePx(), sizeUnits);
    if (JSON.stringify(moved) === JSON.stringify(art.textRules))
    {
        return;
    }
    const next = {
        ...art,
        textRules: moved,
    };
    state.gameContent[key] = isText
        ? JSON.stringify(next, null, config.indent)
        : next;
}

/** Applies the open project's saved text layout draft; call when a project loads. */
export function SyncCardTextBoxFromDraft()
{
    migrateDraftSizes();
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
