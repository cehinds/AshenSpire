// Layouts to a file and back: export one layout or every saved layout, and import a file.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { Say } from '../panels/panelsActions.js';
import {
    CopiedLayoutEntry,
    ExportableLayouts,
    LayoutBundleJson,
    LayoutFileJson,
    LayoutFileName,
    OversizedLayouts,
    ReadLayoutImport,
} from '../panels/panelsLayoutLibrary.js';
import { LayoutConfig } from '../panels/panelsShared.js';
import {
    GetSavedLayouts,
    GetZoneFit,
} from '../panels/panelsStore.js';
import {
    DownloadLayoutJson,
    PickLayoutFile,
} from './layoutFiles.js';
import { AddLayoutsFromFile } from './layoutLibraryActions.js';

const { messages } = layoutManager;
const NONE = 0;

/** Exports one layout, built-in or saved, as a layout file with its name. */
export function ExportLayout(layout)
{
    const entry = CopiedLayoutEntry(layout, layout.name);
    DownloadLayoutJson(LayoutFileName(entry.name), LayoutFileJson(entry, GetZoneFit()));
    Say(messages.exported, { title: entry.name });
}

function sayExportedAll(saved, exported)
{
    const tooBig = OversizedLayouts(saved);
    const tokens = {
        count: exported.length,
        max: LayoutConfig.library.maxSavedLayouts,
        names: tooBig.map((layout) => layout.name).join(layoutManager.nameJoiner),
    };
    if (tooBig.length > NONE)
    {
        Say(messages.exportedSkipped, tokens);
        return;
    }
    Say(exported.length < saved.length
        ? messages.exportedFirst
        : messages.exportedAll, tokens);
}

/** Exports the saved layouts that fit one file; says which were left out, and why. */
export function ExportAllLayouts()
{
    const saved = GetSavedLayouts();
    const exported = ExportableLayouts(saved);
    DownloadLayoutJson(
        LayoutConfig.library.exportAllFileName,
        LayoutBundleJson(exported, GetZoneFit()),
    );
    sayExportedAll(saved, exported);
}

/** Asks for a layout file and adds what it holds; resolves the names added, none when refused. */
export async function ImportLayouts()
{
    const file = await PickLayoutFile();
    if (!file)
    {
        return [];
    }
    const result = ReadLayoutImport(file.text);
    if (result.problem)
    {
        Say(messages.importFailed, { problem: result.problem });
        return [];
    }
    return AddLayoutsFromFile(result.entries);
}
