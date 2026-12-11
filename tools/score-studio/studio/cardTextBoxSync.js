// Keeps the rules text box settings the card faces read in step with the Card text box section
// as it edits them, then draws the gallery and the inspector again.
import config from './cardTextBoxSync.json' with { type: 'json' };
import { SetRulesTextBoxPreview, SetTextRulesPreview } from '../engineAdapter.js';
import { RedrawGallery } from './workspace/gallery/galleryGrid.js';
import { RedrawInspector } from './workspace/inspector/inspectorRedraw.js';

function valueIn(files, path)
{
    const found = files.find((file) => file.path === config.file);
    if (!found)
    {
        return undefined;
    }
    try
    {
        return path.reduce((node, key) => node?.[key], JSON.parse(found.text));
    }
    catch
    {
        return undefined;
    }
}

function onContentSync(event)
{
    const files = event?.detail?.files ?? [];
    const textBox = valueIn(files, config.path);
    const textRules = valueIn(files, config.rulesPath);
    if (!textBox)
    {
        return;
    }
    SetRulesTextBoxPreview(textBox);
    SetTextRulesPreview(textRules);
    RedrawGallery();
    RedrawInspector();
}

/** Starts following the text box settings; later calls do nothing. */
export function InstallCardTextBoxSync()
{
    window.removeEventListener(config.syncEvent, onContentSync);
    window.addEventListener(config.syncEvent, onContentSync);
}
