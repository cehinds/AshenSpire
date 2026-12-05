// Layouts to a file and back: export one layout or every saved layout, and import a file.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { Say } from '../panels/panelsActions.js';
import {
    CopiedLayoutEntry,
    ExportableLayouts,
    LayoutBundleJson,
    LayoutFileJson,
    LayoutFileName,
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

/** Exports one layout, built-in or saved, as a layout file with its name. */
export function ExportLayout(layout)
{
    const entry = CopiedLayoutEntry(layout, layout.name);
    DownloadLayoutJson(LayoutFileName(entry.name), LayoutFileJson(entry, GetZoneFit()));
    Say(messages.exported, { title: entry.name });
}

/** Exports every saved layout into one file. */
export function ExportAllLayouts()
{
    const exported = ExportableLayouts(GetSavedLayouts());
    DownloadLayoutJson(
        LayoutConfig.library.exportAllFileName,
        LayoutBundleJson(exported, GetZoneFit()),
    );
    const isPartial = exported.length < GetSavedLayouts().length;
    Say(isPartial
        ? messages.exportedFirst
        : messages.exportedAll, {
        count: exported.length,
        max: LayoutConfig.library.maxSavedLayouts,
    });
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
