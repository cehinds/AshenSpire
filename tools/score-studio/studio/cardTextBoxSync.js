// Keeps the rules text box settings the card faces read in step with the Card text box section
// as it edits them, then draws the gallery and the inspector again.
import config from './cardTextBoxSync.json' with { type: 'json' };
import { ApplyCardTextBox } from './cardTextBoxApply.js';
import {
    HoldsSizeMultiple,
    MigrateFrames,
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

function draftArt(key)
{
    const stored = state.gameContent?.[key];
    const isText = typeof stored === config.stringType;

    return {
        isText,
        art: isText
            ? JSON.parse(stored)
            : stored,
    };
}

function storeDraftArt(key, isText, next)
{
    state.gameContent[key] = isText
        ? JSON.stringify(next, null, config.indent)
        : next;
}

// Turns the draft's older settings into the current ones, so the text keeps its look: size
// multiples into sizes, a layer fit into a frame and pin, and text line offsets (dropped, and
// listed in the migration log).
function migrateDraft()
{
    const { file, rootKey } = config.migrate;
    const key = file + config.keyJoin + rootKey;
    const { isText, art } = draftArt(key);
    if (!art?.textRules)
    {
        return;
    }
    const { sizeUnits } = RulesInForce();
    const sized = HoldsSizeMultiple(art.textRules)
        ? {
            ...art,
            textRules: MigrateTextRules(art.textRules, sizeUnits.migrateLayerPx, sizeUnits),
        }
        : art;
    const framed = MigrateFrames(sized, config.migrate.frames);
    const changed = JSON.stringify(framed.art) !== JSON.stringify(art);
    if (!changed)
    {
        return;
    }
    const logged = {
        ...framed.art,
        [config.migrate.frames.logKey]: [
            ...(framed.art[config.migrate.frames.logKey] ?? []),
            ...framed.log,
        ],
    };
    storeDraftArt(key, isText, logged);
    applyTexts(new Map(Object.entries(state.gameContent)));
    RedrawGallery();
    RedrawInspector();
}

/** Applies the open project's saved text layout draft; call when a project loads. */
export function SyncCardTextBoxFromDraft()
{
    migrateDraft();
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
