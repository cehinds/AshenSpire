// Writes the default layout document to its game file through the Game rules save path, so the
// file shows in Changes and is saved, kept in the project or committed like any other content.
import config from '../config/layoutDefaults.json' with { type: 'json' };
import {
    DefaultLayoutFile,
    DocumentWithFormRow,
    DocumentWithSetting,
    SetDefaultLayoutDocument,
} from './layoutDefaults.js';

// Loaded when used: the Game rules editor pulls in modules that import the Advanced settings.
const loadHost = () => import(config.modules.host);
const loadEditor = () => import(config.modules.editor);

/** Makes the document the default layout and saves its file; resolves when the save is done. */
export async function SaveDefaultLayout(document)
{
    SetDefaultLayoutDocument(document);
    const host = await loadHost();
    const editor = await loadEditor();
    await host.OpenGameRules();
    const store = await editor.ContentEditorStore();
    const file = DefaultLayoutFile();
    await store.Load(file);
    store.SetRoot(file, document);
    await editor.SaveDirtyContentEditor();
}

/** Changes one setting of the default layout and saves its file; false for a refused value. */
export async function ChangeLayoutDefault(name, value)
{
    const document = DocumentWithSetting(name, value);
    if (!document)
    {
        return false;
    }
    await SaveDefaultLayout(document);
    return true;
}

/** Changes one Form rows size of the default layout, applies it to open forms and saves.
 * False for a value out of range. */
export async function ChangeFormRow(id, value)
{
    const document = DocumentWithFormRow(id, value);
    if (!document)
    {
        return false;
    }
    await SaveDefaultLayout(document);
    return true;
}
