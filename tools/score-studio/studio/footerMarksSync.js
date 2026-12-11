// Keeps the marks the card faces draw (Sigils, tag marks, footer and rail settings, the chain's
// rail marks) in step with the Game rules sections: live as they edit, and from the open
// project's saved drafts when it loads.
import config from './footerMarksSync.json' with { type: 'json' };
import { ParseCsvTable } from '../contentEditor/csvText.js';
import {
    SetActionSigilPreview,
    SetCardTypesPreview,
    SetFooterMarkPreview,
    SetRailMarkBoxPreview,
} from '../engineAdapter.js';
import { MergedCardTypesDraft } from './liveCardTypes.js';
import { WhenThawed } from './fitFreeze.js';
import { state } from './studioState.js';
import { RedrawGallery } from './workspace/gallery/galleryGrid.js';
import { RedrawInspector } from './workspace/inspector/inspectorRedraw.js';

function jsonValueIn(texts, path, keys)
{
    const text = texts.get(path);
    if (!text)
    {
        return undefined;
    }
    try
    {
        return keys.reduce((node, key) => node?.[key], JSON.parse(text));
    }
    catch
    {
        return undefined;
    }
}

function tagMarksIn(texts)
{
    const path = [...texts.keys()].find((candidate) => candidate.endsWith(config.tagFile));
    if (!path)
    {
        return undefined;
    }
    const { columns, rows } = ParseCsvTable(texts.get(path));
    const idIndex = columns.indexOf(config.idColumn);
    return Object.fromEntries(rows.map((cells) => [
        cells[idIndex],
        Object.fromEntries(config.tagMarkColumns.map((column) => [
            column,
            cells[columns.indexOf(column)] ?? config.blank,
        ])),
    ]));
}

function foldRailSigilsIn(texts)
{
    const folds = jsonValueIn(texts, config.textFile, config.foldPath);
    if (!folds)
    {
        return undefined;
    }
    return Object.fromEntries(
        Object.entries(folds)
            .filter(([, rule]) => rule?.[config.foldField])
            .map(([tagId, rule]) => [tagId, rule[config.foldField]]),
    );
}

function applyTexts(texts)
{
    const marks = jsonValueIn(texts, config.footerFile, config.marksPath);
    const footer = jsonValueIn(texts, config.footerFile, config.footerPath);
    const tagMarks = tagMarksIn(texts);
    const foldRailSigils = foldRailSigilsIn(texts);
    const railBox = jsonValueIn(texts, config.railFile, config.railPath);
    const cardTypes = MergedCardTypesDraft(texts.get(config.cardTypesFile));
    if (!marks && !footer && !tagMarks && !foldRailSigils && !railBox && !cardTypes)
    {
        return false;
    }
    if (marks)
    {
        SetActionSigilPreview(marks);
    }
    SetFooterMarkPreview({
        tagMarks,
        footer,
        foldRailSigils,
    });
    if (railBox)
    {
        SetRailMarkBoxPreview(railBox);
    }
    SetCardTypesPreview(cardTypes);
    return true;
}

function redraw()
{
    RedrawGallery();
    RedrawInspector();
}

function onContentSync(event)
{
    const files = event?.detail?.files ?? [];
    const texts = new Map(files.map((file) => [file.path, file.text]));
    if (applyTexts(texts))
    {
        WhenThawed(redraw);
    }
}

/** Applies the open project's saved drafts of the mark files; call when a project loads. */
export function SyncFooterMarksFromDraft()
{
    const drafts = state.gameContent ?? {};
    applyTexts(new Map(Object.entries(drafts)));
}

/** Starts following the marks live; later calls do nothing. */
export function InstallFooterMarksSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
